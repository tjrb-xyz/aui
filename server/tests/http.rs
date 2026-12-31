// SPDX-License-Identifier: MIT
//! The server over real sockets, with stand-in apps.
#![allow(clippy::unwrap_used)]

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;

use audio_shelld::apps::{Apps, origin};
use audio_shelld::engine::{Engine, Options};
use audio_shelld::http::{Shell, router};
use audio_shelld::packages::Packages;
use audio_shelld::run::{self, Runner};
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

fn runner(home: &Home, apps: &Arc<Apps>) -> Arc<Runner> {
    let options =
        run::Options { on: true, home: home.0.clone(), also: vec![], origins: vec!["http://127.0.0.1:8475".into()], share: None };
    Runner::start(options, apps.clone()).unwrap()
}

async fn shell(home: &Home) -> SocketAddr {
    shell_with(home, None, None).await.0
}

async fn shell_with(home: &Home, first: Option<SocketAddr>, program: Option<PathBuf>) -> (SocketAddr, Arc<Engine>) {
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = door.local_addr().unwrap();
    let first = first.map(|a| origin(&a.to_string()).unwrap());
    let apps = Arc::new(Apps::open(&home.0, first).unwrap());
    let engine = Engine::start(Options {
        program,
        start: true,
        home: Some(home.0.join("engine")),
        driver: Some(home.0.join("packages/driver")),
    })
    .unwrap();
    let runner = runner(home, &apps);
    let packages = Packages::new(home.0.join("shelf"), &home.0);
    let sound = Sound::open(&home.0, None, engine.clone()).unwrap();
    let app = router(Arc::new(Shell {
        apps,
        engine: engine.clone(),
        runner,
        packages,
        sound,
        token: "secret".into(),
        hosts: vec![at.to_string()],
    }));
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
    assert!(args.trim_end().ends_with(&format!("--driver-dir {}", home.0.join("packages/driver").display())), "{args}");

    let bad = script("bad", "echo 'audio-engined: the port is taken' >&2\nexit 3");
    let (at, engine) = shell_with(&home, None, Some(bad)).await;
    let e = engine_until(at, |e| e["status"]["state"] == "warning").await;
    assert!(e["status"]["text"].as_str().unwrap().contains("the port is taken"), "{e}");
    engine.stop().await;

    let (at, _) = shell_with(&home, None, None).await;
    let e = engine_until(at, |e| e["status"]["state"] == "warning").await;
    assert!(e["status"]["text"].as_str().unwrap().contains("--engine PATH"), "{e}");
}

/// Asks for the whole list until it is as `ok` wants.
async fn list_until(at: SocketAddr, ok: impl Fn(&Value) -> bool) -> Value {
    let mut last = Value::Null;
    for _ in 0..100 {
        last = call(at, Method::GET, "/api/v1/apps", &[TOKEN], None).await.1;
        if ok(&last) {
            return last;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    unreachable!("the list stayed at {last}")
}

#[cfg(unix)]
fn package(home: &Home, folder: &str, port: u16, version: &str, program: &str) {
    use std::os::unix::fs::PermissionsExt;
    let to = home.0.join("packages").join(folder);
    std::fs::create_dir_all(to.join("bin")).unwrap();
    std::fs::write(to.join("bin/serve"), format!("#!/bin/sh\n{program}")).unwrap();
    std::fs::set_permissions(to.join("bin/serve"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let about = json!({"audio_shell": 1, "id": "xyz.test.kept", "name": "Kept", "version": version, "summary": "A stand-in.",
        "server": {"program": "serve", "run": ["serve", "--port", "{port}", "--ui", "{files}/ui"], "share": ["--tailnet", "{address}"], "port": port}});
    std::fs::write(to.join("audio-shell.json"), about.to_string()).unwrap();
}

#[cfg(unix)]
#[tokio::test]
async fn a_packaged_app_is_run_updated_sent_away_and_taken_back() {
    let home = home("packages");
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = door.local_addr().unwrap().port();
    drop(door);
    let log = home.0.join("log");
    let program = format!(
        "echo \"start $* $AUDIO_SHELL_ORIGINS\" >> {0}\ntrap 'echo stop >> {0}; exit 0' INT\nwhile :; do sleep 0.02; done",
        log.display()
    );
    package(&home, "xyz.test.kept", port, "1", &program);
    package(&home, "xyz.test.kept.new", port, "1", "exit 1"); // still being copied
    let (at, engine) = shell_with(&home, None, None).await;
    let logged = || std::fs::read_to_string(&log).unwrap_or_default();

    // Started, and not there yet.
    let got = list_until(at, |v| v["apps"][0]["ours"] == true).await;
    assert_eq!((&got["apps"][0]["problem"], &got["apps"][0]["packaged"]), (&json!("Starting…"), &json!(true)));
    assert_eq!(got["apps"].as_array().unwrap().len(), 1);
    // Then it answers. The stand-in for its server is here, since a script can't be one.
    let door = TcpListener::bind(("127.0.0.1", port)).await.unwrap();
    tokio::spawn(async move { axum::serve(door, stand_in("xyz.test.kept")).await });
    let got = list_until(at, |v| v["apps"][0]["app"].is_object()).await;
    let app = &got["apps"][0];
    assert_eq!((&app["problem"], &app["url"]), (&Value::Null, &json!(format!("http://127.0.0.1:{port}/"))));
    let files = home.0.join("packages/xyz.test.kept/files/ui");
    assert_eq!(logged(), format!("start serve --port {port} --ui {} http://127.0.0.1:8475\n", files.display()));

    // Connected by hand too, it is still one app.
    let add = json!({"url": format!("127.0.0.1:{port}")});
    assert_eq!(call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(add)).await.0, StatusCode::CREATED);
    assert_eq!(list_until(at, |_| true).await["apps"].as_array().unwrap().len(), 1);
    assert_eq!(
        call(at, Method::DELETE, &format!("/api/v1/apps/xyz.test.kept@127.0.0.1:{port}"), &[TOKEN], None).await.0,
        StatusCode::NO_CONTENT
    );
    // Sent away: stopped, still on this computer, and not in use at the next start either.
    let got = list_until(at, |v| v["unused"][0]["id"] == "xyz.test.kept").await;
    assert_eq!(got["apps"][0]["packaged"], false, "only the one connected by hand is left");
    for _ in 0..50 {
        if logged().ends_with("stop\n") {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    assert!(logged().ends_with("stop\n"), "{}", logged());
    assert_eq!(
        std::fs::read_to_string(home.0.join("off.json")).unwrap().replace(char::is_whitespace, ""),
        r#"["xyz.test.kept"]"#
    );
    let back = json!({"id": "xyz.test.kept"});
    assert_eq!(call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(back)).await.0, StatusCode::NO_CONTENT);
    let got = list_until(at, |v| v["apps"][0]["packaged"] == true).await;
    assert_eq!(got["unused"], json!([]));
    assert_eq!(
        call(at, Method::POST, "/api/v1/apps", &[TOKEN], Some(json!({"id": "xyz.test.none"}))).await.0,
        StatusCode::NOT_FOUND
    );
    engine.stop().await;
}

#[cfg(unix)]
#[tokio::test]
async fn a_packaged_app_that_ends_says_why_and_a_newer_one_replaces_it() {
    let home = home("package-fails");
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = door.local_addr().unwrap().port();
    drop(door);
    package(&home, "xyz.test.kept", port, "1", "echo 'the library is locked' >&2\nexit 3");
    let (at, _) = shell_with(&home, None, None).await;
    let got = list_until(at, |v| v["apps"][0]["problem"].as_str().is_some_and(|p| p.contains("the library is locked"))).await;
    assert_eq!(got["apps"][0]["ours"], false);
    // An update is the package's folder with newer files in it.
    let log = home.0.join("log");
    package(&home, "xyz.test.kept", port, "2", &format!("echo two > {}\nsleep 5", log.display()));
    list_until(at, |v| v["apps"][0]["ours"] == true).await;
    for _ in 0..50 {
        if log.exists() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    assert_eq!(std::fs::read_to_string(log).unwrap(), "two\n");
}

#[tokio::test]
async fn a_program_that_is_not_the_app_at_its_port_is_named_and_left_alone() {
    let home = home("package-port");
    let other = serve(stand_in("xyz.test.other")).await;
    let to = home.0.join("packages/xyz.test.kept/bin");
    std::fs::create_dir_all(&to).unwrap();
    std::fs::write(to.join("serve"), "").unwrap();
    let about = json!({"audio_shell": 1, "id": "xyz.test.kept", "name": "Kept", "server": {"program": "serve", "run": [], "port": other.port()}});
    std::fs::write(home.0.join("packages/xyz.test.kept/audio-shell.json"), about.to_string()).unwrap();
    let (at, _) = shell_with(&home, None, None).await;
    let got = list_until(at, |v| v["apps"][0]["problem"].as_str().is_some_and(|p| p.contains("is at port"))).await;
    assert_eq!(got["apps"][0]["problem"], format!("xyz.test.other is at port {}, which Kept needs.", other.port()));
    assert_eq!(got["apps"][0]["ours"], false);
}

/// A package on the shelf, with a program that only waits.
#[cfg(unix)]
fn shelved(home: &Home, id: &str, about: Value) {
    use std::os::unix::fs::PermissionsExt;
    let to = home.0.join("shelf").join(id);
    std::fs::create_dir_all(to.join("bin")).unwrap();
    std::fs::create_dir_all(to.join("files/deep")).unwrap();
    std::fs::write(to.join("files/deep/a"), "a").unwrap();
    std::fs::write(to.join("bin/serve"), "#!/bin/sh\nwhile :; do sleep 0.02; done").unwrap();
    std::fs::set_permissions(to.join("bin/serve"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let mut all = json!({"audio_shell": 1, "id": id, "name": id, "version": "1"});
    all.as_object_mut().unwrap().extend(about.as_object().unwrap().clone());
    std::fs::write(to.join("audio-shell.json"), all.to_string()).unwrap();
}

#[cfg(unix)]
#[tokio::test]
async fn a_package_is_installed_with_the_one_that_comes_with_it_updated_and_removed() {
    let home = home("install");
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = door.local_addr().unwrap().port();
    drop(door);
    let app = |version: &str| {
        json!({"version": version, "with": ["xyz.test.driver", "xyz.test.elsewhere"],
        "server": {"program": "serve", "run": [], "port": port}})
    };
    shelved(&home, "xyz.test.app", app("1"));
    shelved(&home, "xyz.test.driver", json!({"kind": "driver"}));
    std::fs::write(home.0.join("off.json"), r#"["xyz.test.app"]"#).unwrap(); // sent away once, and wanted now
    let (at, _) = shell_with(&home, None, None).await;
    let states = |v: &Value| {
        let all = v["packages"].as_array().unwrap().iter();
        all.map(|p| p["state"].as_str().unwrap().to_owned()).collect::<Vec<_>>().join(" ")
    };
    let got = list_until(at, |_| true).await;
    assert_eq!(states(&got), "offered offered");
    assert_eq!(got["packages"][0]["missing"], json!(["xyz.test.elsewhere"]));
    assert_eq!(got["packages"][1]["kind"], "driver");
    assert_eq!(got["apps"], json!([]), "what is only offered doesn't run");

    let one = "/api/v1/packages/xyz.test.app";
    assert_eq!(call(at, Method::POST, one, &[], None).await.0, StatusCode::UNAUTHORIZED);
    let (code, said) = call(at, Method::POST, one, &[TOKEN], None).await;
    assert_eq!((code, said), (StatusCode::ACCEPTED, json!({"installing": ["xyz.test.driver", "xyz.test.app"]})));
    let got = list_until(at, |v| states(v) == "installed installed" && v["apps"][0]["ours"] == true).await;
    assert_eq!(got["apps"].as_array().unwrap().len(), 1, "a driver is not an app");
    assert_eq!(std::fs::read_to_string(home.0.join("packages/xyz.test.driver/files/deep/a")).unwrap(), "a");

    // audio-shell came with a newer one. Its companion is as it was, and is left alone.
    shelved(&home, "xyz.test.app", app("2"));
    let got = list_until(at, |v| v["packages"][0]["update"] == true).await;
    assert_eq!((&got["packages"][0]["version"], &got["packages"][1]["update"]), (&json!("1"), &json!(false)));
    let said = call(at, Method::POST, one, &[TOKEN], None).await.1;
    assert_eq!(said, json!({"installing": ["xyz.test.app"]}));
    list_until(at, |v| v["packages"][0]["version"] == "2" && states(v) == "installed installed").await;

    assert_eq!(call(at, Method::DELETE, one, &[TOKEN], None).await.0, StatusCode::NO_CONTENT);
    let got = list_until(at, |v| v["apps"] == json!([])).await;
    assert_eq!(states(&got), "offered installed", "the driver is its own package");
    assert_eq!(call(at, Method::DELETE, one, &[TOKEN], None).await.0, StatusCode::NOT_FOUND);
    let left: Vec<_> = std::fs::read_dir(home.0.join("packages")).unwrap().map(|f| f.unwrap().file_name()).collect();
    assert_eq!(left, ["xyz.test.driver"], "nothing half done stays");
}

#[cfg(unix)]
#[tokio::test]
async fn only_whole_packages_from_the_shelf_are_installed() {
    let home = home("install-refused");
    shelved(&home, "xyz.test.linked", json!({"kind": "driver"}));
    std::os::unix::fs::symlink("/etc/hosts", home.0.join("shelf/xyz.test.linked/files/hosts")).unwrap();
    shelved(&home, "xyz.test.named", json!({"id": "xyz.test.other", "kind": "driver"}));
    let at = shell(&home).await;
    for id in ["xyz.test.named", "xyz.test.other", "..%2Fshelf%2Fxyz.test.linked", "%2Fetc"] {
        let code = call(at, Method::POST, &format!("/api/v1/packages/{id}"), &[TOKEN], None).await.0;
        assert_eq!(code, StatusCode::NOT_FOUND, "{id}");
    }
    assert_eq!(call(at, Method::POST, "/api/v1/packages/xyz.test.linked", &[TOKEN], None).await.0, StatusCode::ACCEPTED);
    let got = list_until(at, |v| v["packages"][0]["state"] == "failed").await;
    assert!(got["packages"][0]["problem"].as_str().unwrap().contains("neither a file nor a folder"), "{got}");
    assert_eq!(std::fs::read_dir(home.0.join("packages")).unwrap().count(), 0);
}

/// A person on another device reaches the shell by another name, and is given no app's token.
#[tokio::test]
async fn the_token_of_an_apps_own_page_is_for_a_person_here() {
    let home = home("package-token");
    let kept = serve(stand_in("xyz.test.kept")).await;
    let to = home.0.join("packages/xyz.test.kept");
    std::fs::create_dir_all(to.join("bin")).unwrap();
    std::fs::write(to.join("bin/serve"), "").unwrap();
    // The one place a test can keep it, without changing the variables every other test reads too.
    let name = format!("audio-shell-test-{}", std::process::id());
    let user = PathBuf::from(std::env::var_os("HOME").unwrap());
    let folder = if cfg!(target_os = "macos") {
        user.join("Library/Application Support")
    } else {
        std::env::var_os("XDG_DATA_HOME").map_or(user.join(".local/share"), PathBuf::from)
    };
    std::fs::create_dir_all(&folder).unwrap();
    let file = folder.join(&name);
    std::fs::write(&file, " its own \n").unwrap();
    let about = |token_file: &str| {
        let about = json!({"audio_shell": 1, "id": "xyz.test.kept", "name": "Kept",
            "server": {"program": "serve", "run": [], "port": kept.port(), "token_file": token_file}});
        std::fs::write(to.join("audio-shell.json"), about.to_string()).unwrap();
    };
    about(&format!("{{data}}/{name}"));
    let door = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let at = door.local_addr().unwrap();
    let apps = Arc::new(Apps::open(&home.0, None).unwrap());
    let engine = Engine::start(Options {
        program: None,
        start: true,
        home: Some(home.0.join("engine")),
        driver: Some(home.0.join("packages/driver")),
    })
    .unwrap();
    let runner = runner(&home, &apps);
    let hosts = vec![at.to_string(), "studio.ts.net".into()];
    let packages = Packages::new(home.0.join("shelf"), &home.0);
    let sound = Sound::open(&home.0, None, engine.clone()).unwrap();
    let app = router(Arc::new(Shell { apps, engine, runner, packages, sound, token: "secret".into(), hosts }));
    tokio::spawn(async move { axum::serve(door, app).await });

    let got = list_until(at, |v| v["apps"][0]["app"].is_object()).await;
    let there = call(at, Method::GET, "/api/v1/apps", &[TOKEN, ("host", "studio.ts.net")], None).await.1;
    std::fs::remove_file(&file).unwrap();
    assert_eq!(got["apps"][0]["token"], "its own");
    assert_eq!((&there["apps"][0]["id"], there["apps"][0].get("token")), (&json!("xyz.test.kept"), None));
    // A place outside the two folders is no place.
    about("{data}/../../etc/passwd");
    list_until(at, |v| v["apps"].as_array().is_some_and(Vec::is_empty)).await;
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
