// SPDX-License-Identifier: MIT
//! The server over real sockets, with stand-in apps.
#![allow(clippy::unwrap_used)]

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use audio_shelld::apps::Apps;
use audio_shelld::http::{Shell, router};
use axum::response::Redirect;
use axum::routing::get;
use axum::{Json, Router};
use reqwest::{Client, Method, StatusCode};
use serde_json::{Value, json};
use tokio::net::TcpListener;

async fn serve(app: Router) -> SocketAddr {
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = door.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(door, app).await });
    at
}

fn stand_in(id: &str) -> Router {
    let d = json!({"contract": 1, "id": id, "name": id, "views": [{"id": "main", "name": "Main", "url": "/"}]});
    Router::new().route("/.well-known/audio-shell-app", get(move || async move { Json(d) }))
}

struct Home(PathBuf);
impl Drop for Home {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn home(name: &str) -> Home {
    let dir = std::env::temp_dir().join(format!("audio-shell-test-{}-{name}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    Home(dir)
}

async fn shell(home: &Home) -> SocketAddr {
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = door.local_addr().unwrap();
    let apps = Arc::new(Apps::open(&home.0).unwrap());
    let app = router(Arc::new(Shell { apps, token: "secret".into(), hosts: vec![at.to_string()] }));
    tokio::spawn(async move { axum::serve(door, app).await });
    at
}

async fn call(at: SocketAddr, method: Method, path: &str, head: &[(&str, &str)], body: Option<Value>) -> (StatusCode, Value) {
    let client = Client::builder().no_proxy().build().unwrap();
    let mut req = client.request(method, format!("http://{at}{path}"));
    for (k, v) in head {
        req = req.header(*k, *v);
    }
    if let Some(b) = body {
        req = req.header("content-type", "application/json").body(b.to_string());
    }
    let res = req.send().await.unwrap();
    let status = res.status();
    (status, serde_json::from_str(&res.text().await.unwrap()).unwrap_or(Value::Null))
}

const TOKEN: (&str, &str) = ("authorization", "Bearer secret");

#[tokio::test]
async fn connects_lists_keeps_and_removes_an_app() {
    let home = home("list");
    let at = shell(&home).await;
    let app = serve(stand_in("xyz.test.one")).await;
    let add = json!({"url": app.to_string()});
    assert_eq!(call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(add.clone())).await.0, StatusCode::CREATED);
    assert_eq!(call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(add)).await.0, StatusCode::CONFLICT);

    // Another start reads the same list.
    let again = shell(&home).await;
    let (_, got) = call(again, Method::GET, "/api/v1/apps", &[TOKEN], None).await;
    let one = &got["apps"][0];
    assert_eq!((one["place"].as_str(), one["private"].as_bool()), (Some("this-computer"), Some(true)));
    assert_eq!(one["app"]["views"][0]["url"], format!("http://{app}/"));

    // The same app on another server is another entry, and each goes by its own key.
    let other = serve(stand_in("xyz.test.one")).await;
    let add = json!({"url": other.to_string()});
    assert_eq!(call(again, Method::POST, "/api/v1/apps", &[TOKEN], Some(add)).await.0, StatusCode::CREATED);
    let key = format!("/api/v1/apps/xyz.test.one@{app}");
    assert_eq!(call(again, Method::DELETE, &key, &[TOKEN], None).await.0, StatusCode::NO_CONTENT);
    assert_eq!(call(again, Method::DELETE, &key, &[TOKEN], None).await.0, StatusCode::NOT_FOUND);
    let (_, got) = call(again, Method::GET, "/api/v1/apps", &[TOKEN], None).await;
    assert_eq!(got["apps"].as_array().unwrap().len(), 1);
    assert_eq!(got["apps"][0]["key"], format!("xyz.test.one@{other}"));
}

#[tokio::test]
async fn an_app_that_is_gone_or_replaced_stays_listed_with_the_reason() {
    let home = home("away");
    let replaced = serve(stand_in("xyz.test.new")).await;
    let list = json!([{"id": "xyz.test.gone", "url": "http://127.0.0.1:1/", "name": "Gone"},
                      {"id": "xyz.test.old", "url": format!("http://{replaced}/"), "name": "Old"}]);
    std::fs::write(home.0.join("apps.json"), list.to_string()).unwrap();
    let (_, got) = call(shell(&home).await, Method::GET, "/api/v1/apps", &[TOKEN], None).await;
    assert!(got["apps"][0]["problem"].as_str().unwrap().contains("Nothing answered"));
    assert_eq!(got["apps"][1]["app"], Value::Null);
    assert!(got["apps"][1]["problem"].as_str().unwrap().contains("xyz.test.new is at this address now"));
}

#[tokio::test]
async fn refuses_what_is_no_app_and_follows_no_redirect() {
    let at = shell(&home("none")).await;
    let app = serve(stand_in("xyz.test.target")).await;
    let to = format!("http://{app}/.well-known/audio-shell-app");
    let redirect = serve(Router::new().fallback(move || async move { Redirect::temporary(&to) })).await;
    let page = serve(Router::new().fallback(|| async { "<!doctype html>" })).await;
    for other in [redirect, page] {
        let (status, got) = call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(json!({"url": other.to_string()}))).await;
        assert_eq!(status, StatusCode::BAD_GATEWAY);
        assert!(got["error"].as_str().unwrap().contains("doesn't say it is an audio-shell app"));
    }
    assert_eq!(
        call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(json!({"url": "file:///x"}))).await.0,
        StatusCode::BAD_REQUEST
    );
}

#[tokio::test]
async fn the_door() {
    let at = shell(&home("door")).await;
    let own = format!("http://{at}");
    let get = |head: Vec<(&'static str, String)>, path: &'static str| async move {
        let head: Vec<_> = head.iter().map(|(k, v)| (*k, v.as_str())).collect();
        call(at, Method::GET, path, &head, None).await.0
    };
    let token = || ("authorization", "Bearer secret".to_string());
    assert_eq!(get(vec![], "/api/v1/apps").await, StatusCode::UNAUTHORIZED);
    assert_eq!(get(vec![("authorization", "Bearer secre".into())], "/api/v1/apps").await, StatusCode::UNAUTHORIZED);
    assert_eq!(get(vec![token(), ("origin", own)], "/api/v1/apps").await, StatusCode::OK);
    assert_eq!(get(vec![token(), ("origin", "http://evil.example".into())], "/api/v1/apps").await, StatusCode::FORBIDDEN);
    assert_eq!(get(vec![token(), ("origin", "null".into())], "/api/v1/apps").await, StatusCode::FORBIDDEN);
    assert_eq!(get(vec![token(), ("host", "evil.example".into())], "/api/v1/apps").await, StatusCode::MISDIRECTED_REQUEST);
    // Open without a token: the page, the kit and the shell's own description. Nothing beside them.
    for open in ["/", "/shell.js", "/aui/aui.css", "/.well-known/audio-shell"] {
        assert_eq!(get(vec![], open).await, StatusCode::OK, "{open}");
    }
    assert_eq!(get(vec![], "/aui/../server/Cargo.toml").await, StatusCode::NOT_FOUND);
}
