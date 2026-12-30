// SPDX-License-Identifier: MIT
//! The server over real sockets, with stand-in apps.
#![allow(clippy::unwrap_used)]

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use audio_shelld::apps::{Apps, origin};
use audio_shelld::engine::{Engine, Options};
use audio_shelld::http::{Shell, router};
use audio_shelld::sound::Sound;
use axum::response::Redirect;
use axum::routing::{delete, get, post};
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
    shell_with(home, None, None).await.0
}

async fn shell_with(home: &Home, first: Option<SocketAddr>, program: Option<PathBuf>) -> (SocketAddr, Arc<Engine>) {
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = door.local_addr().unwrap();
    let first = first.map(|a| origin(&a.to_string()).unwrap());
    let apps = Arc::new(Apps::open(&home.0, first).unwrap());
    let engine = Engine::start(Options { program, start: true, home: Some(home.0.join("engine")) }).unwrap();
    let sound = Sound::open(&home.0, None, engine.clone()).unwrap();
    let app =
        router(Arc::new(Shell { apps, engine: engine.clone(), sound, token: "secret".into(), hosts: vec![at.to_string()] }));
    tokio::spawn(async move { axum::serve(door, app).await });
    (at, engine)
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

#[tokio::test]
async fn the_first_run_connects_dsper_and_a_person_can_send_it_away() {
    let home = home("first");
    let dsper = serve(stand_in("xyz.tjrb.dsper")).await;
    let (at, _) = shell_with(&home, Some(dsper), None).await;
    let list = async || call(at, Method::GET, "/api/v1/apps", &[TOKEN], None).await.1["apps"].clone();
    let key = list().await[0]["key"].as_str().unwrap().to_owned();
    assert_eq!(call(at, Method::DELETE, &format!("/api/v1/apps/{key}"), &[TOKEN], None).await.0, StatusCode::NO_CONTENT);
    assert_eq!(list().await, json!([]), "it doesn't come back");
}

/// Asks until the engine's part of the answer is as `ok` wants.
async fn engine_until(at: SocketAddr, ok: impl Fn(&Value) -> bool) -> Value {
    let mut last = Value::Null;
    for _ in 0..100 {
        last = call(at, Method::GET, "/api/v1/apps", &[TOKEN], None).await.1["engine"].clone();
        if ok(&last) {
            return last;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    unreachable!("the engine stayed at {last}")
}

fn wrote_port(home: &Home, at: SocketAddr) {
    std::fs::create_dir_all(home.0.join("engine")).unwrap();
    std::fs::write(home.0.join("engine/engine.json"), json!({"port": at.port()}).to_string()).unwrap();
}

#[tokio::test]
async fn an_engine_that_runs_already_is_used_and_not_started() {
    let home = home("engine-runs");
    let says = || async { Json(json!({"api": "audio-engine", "version": "0.9"})) };
    wrote_port(&home, serve(Router::new().route("/.well-known/audio-engine", get(says))).await);
    let (at, engine) = shell_with(&home, None, Some("/no/such/program".into())).await;
    let e = engine_until(at, |e| e["url"].is_string()).await;
    assert_eq!((&e["version"], &e["ours"], &e["status"]["state"]), (&json!("0.9"), &json!(false), &json!("ok")));
    engine.stop().await;
}

#[cfg(unix)]
#[tokio::test]
async fn the_engine_is_started_and_told_to_stop_and_a_failure_says_why() {
    use std::os::unix::fs::PermissionsExt;
    let home = home("engine-starts");
    // Nothing answers at the port it wrote down before.
    let gone = TcpListener::bind("127.0.0.1:0").await.unwrap().local_addr().unwrap();
    wrote_port(&home, gone);
    let script = |name: &str, body: &str| {
        let p = home.0.join(name);
        std::fs::write(&p, format!("#!/bin/sh\n{body}")).unwrap();
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        p
    };
    let told = home.0.join("told");
    let good = script("good", &format!("trap 'echo \"$*\" > {}; exit 0' INT\nwhile :; do sleep 0.05; done", told.display()));
    let (at, engine) = shell_with(&home, None, Some(good)).await;
    let e = engine_until(at, |e| e["ours"] == true).await;
    assert_eq!(e["status"]["text"], "Starting…");
    engine.stop().await;
    let args = std::fs::read_to_string(told).unwrap();
    assert!(args.starts_with("serve --home "), "{args}");

    let bad = script("bad", "echo 'audio-engined: the port is taken' >&2\nexit 3");
    let (at, engine) = shell_with(&home, None, Some(bad)).await;
    let e = engine_until(at, |e| e["status"]["state"] == "warning").await;
    assert!(e["status"]["text"].as_str().unwrap().contains("the port is taken"), "{e}");
    engine.stop().await;

    let (at, _) = shell_with(&home, None, None).await;
    let e = engine_until(at, |e| e["status"]["state"] == "warning").await;
    assert!(e["status"]["text"].as_str().unwrap().contains("--engine PATH"), "{e}");
}

/// Asks until the sound setup is as `ok` wants.
async fn sound_until(at: SocketAddr, ok: impl Fn(&Value) -> bool) -> Value {
    let mut last = Value::Null;
    for _ in 0..100 {
        last = call(at, Method::GET, "/api/v1/apps", &[TOKEN], None).await.1["sound"].take();
        if ok(&last) {
            return last;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    unreachable!("the sound setup stayed at {last}")
}

/// audio-engine's part in an install: `answer` is what its page gets from the person, `ends` how the job ends.
/// The list holds what was asked with the right token.
async fn engine_stand_in(answer: &'static str, ends: Value) -> (SocketAddr, Arc<std::sync::Mutex<Vec<&'static str>>>) {
    let asked = Arc::new(std::sync::Mutex::new(Vec::new()));
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = door.local_addr().unwrap();
    let note = move |asked: &Arc<std::sync::Mutex<Vec<_>>>, head: &axum::http::HeaderMap, what| {
        assert_eq!(head["authorization"], "Bearer right");
        asked.lock().unwrap().push(what);
    };
    let (put, look, cancel, back) = (asked.clone(), asked.clone(), asked.clone(), asked.clone());
    let app = Router::new()
        .route("/.well-known/audio-engine", get(|| async { Json(json!({"api": "audio-engine", "version": "9"})) }))
        .route(
            "/api/v1/connect",
            post(move |Json(ask): Json<Value>| async move {
                assert_eq!(ask["asks"], json!(["driver:edit"]), "one right, and no more");
                Json(json!({"id": "r1", "secret": "s", "words": ["calm", "river"], "link": format!("http://{at}/connect/r1")}))
            }),
        )
        .route("/api/v1/connect/r1/token", post(move || async move { Json(json!({"state": answer, "token": "right"})) }))
        .route(
            "/api/v1/driver/install",
            post(move |h| async move {
                note(&put, &h, "install");
                Json(json!({}))
            }),
        )
        .route(
            "/api/v1/driver/cancel",
            post(move |h| async move {
                note(&cancel, &h, "cancel");
                Json(json!({}))
            }),
        )
        .route(
            "/api/v1/driver",
            get(move |h| async move {
                note(&look, &h, "look");
                let looks = look.lock().unwrap().iter().filter(|w| **w == "look").count();
                Json(json!({"job": if looks < 3 { json!({"state": "running", "step": "copying"}) } else { ends }}))
            }),
        )
        .route(
            "/api/v1/tokens/self",
            delete(move |h| async move {
                note(&back, &h, "give back");
                Json(json!({}))
            }),
        );
    tokio::spawn(async move { axum::serve(door, app).await });
    (at, asked)
}

#[tokio::test]
async fn the_choice_for_sound_is_kept() {
    let home = home("sound");
    let at = shell(&home).await;
    let got = sound_until(at, |_| true).await;
    assert_eq!((&got["choice"], &got["install"]["stage"]), (&Value::Null, &json!("none")));
    let put = |choice| call(at, Method::PUT, "/api/v1/sound", &[TOKEN], Some(json!({"choice": choice})));
    assert_eq!(put("elsewhere").await.0, StatusCode::BAD_REQUEST);
    assert_eq!(call(at, Method::PUT, "/api/v1/sound", &[], Some(json!({"choice": "device"}))).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(put("device").await.0, StatusCode::NO_CONTENT);
    assert_eq!(sound_until(shell(&home).await, |_| true).await["choice"], "device");
    // With no engine there is nobody to install sadaf, and the choice stays.
    let (status, why) = call(at, Method::POST, "/api/v1/sound/sadaf", &[TOKEN], None).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert!(why["error"].as_str().unwrap().contains("isn't running"), "{why}");
    assert_eq!(sound_until(at, |_| true).await["choice"], "device");
}

async fn install_with(home: &Home, answer: &'static str, ends: Value) -> (SocketAddr, Arc<std::sync::Mutex<Vec<&'static str>>>) {
    let (engine, asked) = engine_stand_in(answer, ends).await;
    wrote_port(home, engine);
    let at = shell(home).await;
    engine_until(at, |e| e["status"]["state"] == "ok").await;
    let (status, got) = call(at, Method::POST, "/api/v1/sound/sadaf", &[TOKEN], None).await;
    assert_eq!(status, StatusCode::ACCEPTED);
    assert_eq!(got["install"]["words"], json!(["calm", "river"]));
    assert_eq!(got["install"]["link"], format!("http://{engine}/connect/r1"));
    (at, asked)
}

#[tokio::test]
async fn sadaf_is_installed_with_one_right_that_is_given_back() {
    let home = home("sadaf");
    let (at, asked) = install_with(&home, "allowed", json!({"state": "done"})).await;
    assert_eq!(sound_until(at, |s| s["install"]["step"] == "copying").await["choice"], Value::Null, "not before it is in");
    let got = sound_until(at, |s| s["install"]["stage"] == "done").await;
    assert_eq!((&got["choice"], &got["install"]["link"]), (&json!("sadaf"), &Value::Null));
    assert_eq!(*asked.lock().unwrap(), ["install", "look", "look", "look", "give back"]);
}

#[tokio::test]
async fn an_install_that_is_not_allowed_fails_or_is_cancelled_changes_no_choice() {
    let denied = home("sadaf-denied");
    let (at, asked) = install_with(&denied, "denied", Value::Null).await;
    assert_eq!(sound_until(at, |s| s["install"]["stage"] == "denied").await["choice"], Value::Null);
    assert!(asked.lock().unwrap().is_empty());

    let failed = home("sadaf-failed");
    let error = json!({"state": "failed", "error": {"sentence": "sadaf wasn't installed.", "hint": "Try again."}});
    let (at, asked) = install_with(&failed, "allowed", error).await;
    let got = sound_until(at, |s| s["install"]["stage"] == "failed").await;
    assert_eq!((&got["choice"], &got["install"]["problem"]), (&Value::Null, &json!("sadaf wasn't installed. Try again.")));
    assert_eq!(asked.lock().unwrap().last(), Some(&"give back"));

    let left = home("sadaf-cancelled");
    let (at, asked) = install_with(&left, "pending", Value::Null).await;
    assert_eq!(call(at, Method::DELETE, "/api/v1/sound/sadaf", &[TOKEN], None).await.0, StatusCode::NO_CONTENT);
    assert_eq!(sound_until(at, |s| s["install"]["stage"] == "cancelled").await["choice"], Value::Null);
    assert!(asked.lock().unwrap().is_empty());
}
