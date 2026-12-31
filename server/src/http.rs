// SPDX-License-Identifier: MIT
//! The shell's own door: its page, and its API behind a token, a Host list and an Origin check.

use std::sync::Arc;

use axum::extract::rejection::JsonRejection;
use axum::extract::{DefaultBodyLimit, Path, Request, State};
use axum::http::{HeaderMap, HeaderValue, StatusCode, Uri, header};
use axum::middleware::{Next, from_fn_with_state};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use include_dir::{Dir, include_dir};
use serde::Deserialize;
use serde_json::json;
use subtle::ConstantTimeEq;

use crate::apps::{Apps, Refusal};
use crate::descriptor::CONTRACT;
use crate::engine::Engine;
use crate::packages::Packages;
use crate::run::Runner;
use crate::sound::{Choice, Sound};

static PAGE: Dir = include_dir!("$CARGO_MANIFEST_DIR/../shell");
static KIT: Dir = include_dir!("$CARGO_MANIFEST_DIR/../dist");

pub struct Shell {
    pub apps: Arc<Apps>,
    pub engine: Arc<Engine>,
    pub runner: Arc<Runner>,
    pub packages: Arc<Packages>,
    pub sound: Arc<Sound>,
    pub token: String,
    /// The `host:port` values a request may name, in lower case.
    pub hosts: Vec<String>,
}

fn refuse(status: StatusCode, sentence: impl Into<String>) -> Response {
    (status, Json(json!({"error": sentence.into()}))).into_response()
}

impl IntoResponse for Refusal {
    fn into_response(self) -> Response {
        match self {
            Self::Bad(s) => refuse(StatusCode::BAD_REQUEST, s),
            Self::Conflict(s) => refuse(StatusCode::CONFLICT, s),
            Self::Unreachable(s) => refuse(StatusCode::BAD_GATEWAY, s),
            Self::Unknown => refuse(StatusCode::NOT_FOUND, "No app is connected under that key."),
            Self::Store(s) => refuse(StatusCode::INTERNAL_SERVER_ERROR, s),
        }
    }
}

pub fn router(shell: Arc<Shell>) -> Router {
    let api = Router::new()
        .route("/api/v1/apps", get(apps).post(add))
        .route("/api/v1/apps/{key}", delete(remove))
        .route("/api/v1/packages/{id}", post(put_in).delete(take_out))
        .route("/api/v1/sound", put(choose))
        .route("/api/v1/sound/sadaf", post(install).delete(cancel))
        .layer(from_fn_with_state(shell.clone(), token));
    Router::new()
        .merge(api)
        .route("/.well-known/audio-shell", get(well_known))
        .fallback(get(file))
        .layer(DefaultBodyLimit::max(16 * 1024))
        .layer(from_fn_with_state(shell.clone(), door))
        .with_state(shell)
}

/// Every request: a Host this server goes by (a rebound name is refused), and no other site's page.
async fn door(State(s): State<Arc<Shell>>, req: Request, next: Next) -> Response {
    let head = |h: &HeaderMap, k| h.get(k).and_then(|v: &HeaderValue| v.to_str().ok()).map(str::to_ascii_lowercase);
    let Some(host) = head(req.headers(), header::HOST).filter(|h| s.hosts.contains(h)) else {
        return refuse(StatusCode::MISDIRECTED_REQUEST, "audio-shell doesn't go by that name. Start it with --allow-host NAME.");
    };
    if req.headers().contains_key(header::ORIGIN)
        && !head(req.headers(), header::ORIGIN).is_some_and(|o| o == format!("http://{host}") || o == format!("https://{host}"))
    {
        return refuse(StatusCode::FORBIDDEN, "Only audio-shell's own page may call it.");
    }
    let mut res = next.run(req).await;
    let h = res.headers_mut();
    h.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    h.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    // The page's own origin goes to the apps it frames: they check who frames them. Never a path.
    h.insert(header::REFERRER_POLICY, HeaderValue::from_static("strict-origin"));
    h.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static(
            "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; \
             img-src 'self' data:; connect-src 'self'; frame-src http: https:; frame-ancestors 'none'; \
             base-uri 'none'; form-action 'none'",
        ),
    );
    res
}

async fn token(State(s): State<Arc<Shell>>, req: Request, next: Next) -> Response {
    let given = req.headers().get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer "));
    if given.is_some_and(|g| bool::from(g.as_bytes().ct_eq(s.token.as_bytes()))) {
        return next.run(req).await;
    }
    refuse(StatusCode::UNAUTHORIZED, "Open audio-shell with the link it printed when it started.")
}

async fn well_known() -> impl IntoResponse {
    Json(json!({"api": "audio-shell", "contract": CONTRACT, "version": env!("CARGO_PKG_VERSION")}))
}

/// A person on another device: the shell's own computer is not theirs, so 127.0.0.1 isn't either.
fn is_away(head: &HeaderMap) -> bool {
    let host = head.get(header::HOST).and_then(|h| h.to_str().ok()).unwrap_or_default().to_ascii_lowercase();
    !(host.starts_with("127.0.0.1:") || host.starts_with("localhost:"))
}

async fn apps(State(s): State<Arc<Shell>>, head: HeaderMap) -> impl IntoResponse {
    let apps = s.apps.all(s.runner.running(is_away(&head))).await;
    Json(
        json!({"apps": apps, "unused": s.runner.unused(), "packages": s.packages.all(), "engine": s.engine.now(), "sound": s.sound.now()}),
    )
}

/// An app at an address, or one on this computer that was sent away before.
#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Add {
    Url(String),
    Id(String),
}

async fn add(State(s): State<Arc<Shell>>, body: Result<Json<Add>, JsonRejection>) -> Response {
    let added = match body {
        Ok(Json(Add::Url(url))) => s.apps.add(&url).await,
        Ok(Json(Add::Id(id))) => {
            return match s.runner.take_back(&id) {
                Ok(()) => StatusCode::NO_CONTENT.into_response(),
                Err(r) => r.into_response(),
            };
        }
        Err(_) => return refuse(StatusCode::BAD_REQUEST, "Send the app's address as {\"url\": \"…\"}."),
    };
    match added {
        Ok(e) => (StatusCode::CREATED, Json(e)).into_response(),
        Err(r) => r.into_response(),
    }
}

/// Installs a package audio-shell came with, by its id, and those that come with it. The list says how it goes.
async fn put_in(State(s): State<Arc<Shell>>, Path(id): Path<String>) -> Response {
    match s.packages.install(&id) {
        Ok(ids) => {
            for id in &ids {
                if let Err(r) = s.runner.want(id) {
                    return r.into_response();
                }
            }
            (StatusCode::ACCEPTED, Json(json!({"installing": ids}))).into_response()
        }
        Err(Refusal::Unknown) => refuse(StatusCode::NOT_FOUND, "This audio-shell doesn't carry that package."),
        Err(r) => r.into_response(),
    }
}

async fn take_out(State(s): State<Arc<Shell>>, Path(id): Path<String>) -> Response {
    match s.packages.remove(&id) {
        Ok(()) => {
            s.runner.forget(&id);
            StatusCode::NO_CONTENT.into_response()
        }
        Err(Refusal::Unknown) => refuse(StatusCode::NOT_FOUND, "That package isn't installed."),
        Err(r) => r.into_response(),
    }
}

async fn remove(State(s): State<Arc<Shell>>, Path(key): Path<String>, head: HeaderMap) -> Response {
    // One the shell runs is stopped and stays on this computer. A connected one is forgotten.
    let packaged = s.runner.running(is_away(&head)).into_iter().find(|r| r.entry.key() == key);
    let done = match packaged {
        Some(r) => s.runner.send_away(&r.entry.id),
        None => s.apps.remove(&key).await,
    };
    match done {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(r) => r.into_response(),
    }
}

#[derive(Deserialize)]
struct Chosen {
    choice: Choice,
}

async fn choose(State(s): State<Arc<Shell>>, body: Result<Json<Chosen>, JsonRejection>) -> Response {
    let Ok(Json(body)) = body else {
        return refuse(StatusCode::BAD_REQUEST, "Send {\"choice\": \"current\"}, \"device\" or \"sadaf\".");
    };
    match s.sound.choose(body.choice) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(r) => r.into_response(),
    }
}

async fn install(State(s): State<Arc<Shell>>) -> Response {
    match s.sound.install().await {
        Ok(()) => (StatusCode::ACCEPTED, Json(json!({"install": s.sound.now().install}))).into_response(),
        Err(r) => r.into_response(),
    }
}

async fn cancel(State(s): State<Arc<Shell>>) -> StatusCode {
    s.sound.cancel();
    StatusCode::NO_CONTENT
}

/// The page, and the kit under `/aui/`. Both are built into the program.
async fn file(uri: Uri) -> Response {
    let path = uri.path().trim_start_matches('/');
    let path = if path.is_empty() { "index.html" } else { path };
    let found = match path.strip_prefix("aui/") {
        Some(p) => KIT.get_file(p),
        None => PAGE.get_file(path),
    };
    let Some(f) = found else {
        return refuse(StatusCode::NOT_FOUND, "There is nothing at that address.");
    };
    let mime = match f.path().extension().and_then(|e| e.to_str()) {
        Some("html") => "text/html; charset=utf-8",
        Some("css") => "text/css; charset=utf-8",
        Some("js" | "mjs") => "text/javascript; charset=utf-8",
        Some("json") => "application/json",
        Some("svg") => "image/svg+xml",
        Some("woff2") => "font/woff2",
        _ => "text/plain; charset=utf-8",
    };
    ([(header::CONTENT_TYPE, mime)], f.contents()).into_response()
}
