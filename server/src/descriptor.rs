// SPDX-License-Identifier: MIT
//! What an app says about itself (sdk/CONTRACT.md), read carefully: everything in it comes
//! from another program. Pure: no network and no clock.

use serde::Serialize;
use serde_json::Value;
use url::Url;

/// The contract this shell speaks.
pub const CONTRACT: u64 = 1;

/// Where an app may answer, in the order they are asked: the shell's own path first, then the
/// paths the apps had before there was a shell.
pub const PATHS: &[&str] = &["/.well-known/audio-shell-app", "/.well-known/la7za", "/.well-known/audio-engine"];

const MAX_VIEWS: usize = 32;
const MAX_DAEMONS: usize = 8;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct View {
    pub id: String,
    pub name: String,
    /// Absolute, and always at the app's own origin.
    pub url: String,
    /// Set for a view made to stand beside another app's, such as a 340 px browser.
    pub width: Option<u64>,
}

/// An app has windows of its own. A daemon is an audio process in the background, and stands in the shell's top bar.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Kind {
    App,
    Daemon,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Health {
    Ok,
    Warning,
    Off,
}

/// How it is doing, in its own words.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Status {
    pub state: Health,
    pub text: String,
}

/// A daemon the app controls, such as dsper's sadaf.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Daemon {
    pub id: String,
    pub name: String,
    pub status: Option<Status>,
    pub summary: Option<String>,
    pub provides: Vec<String>,
    /// Ids of the app's own views that belong to it: its panel, and what its menu opens.
    pub views: Vec<String>,
}

/// The app's first-run setup.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Setup {
    /// It waits for a person: the shell opens it.
    pub needed: bool,
    pub view: String,
    /// Where its devices are picked without that setup.
    pub devices: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Descriptor {
    pub id: String,
    pub name: String,
    pub kind: Kind,
    /// None when it says nothing, or something this shell doesn't know.
    pub status: Option<Status>,
    pub version: Option<String>,
    pub summary: Option<String>,
    pub views: Vec<View>,
    /// What it offers other apps: `library`, `io`, `engine`, `stream`, `session`.
    pub provides: Vec<String>,
    pub daemons: Vec<Daemon>,
    pub setup: Option<Setup>,
}

fn text(v: &Value, key: &str, max: usize) -> Option<String> {
    let s = v.get(key)?.as_str()?.trim();
    if s.is_empty() || s.chars().any(char::is_control) {
        return None;
    }
    Some(s.chars().take(max).collect())
}

fn is_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 128 && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

fn status(answer: &Value) -> Option<Status> {
    let v = answer.get("status")?;
    let state = match v.get("state")?.as_str()? {
        "ok" => Health::Ok,
        "warning" => Health::Warning,
        "off" => Health::Off,
        _ => return None,
    };
    Some(Status { state, text: text(v, "text", 200)? })
}

fn ids(v: &Value, key: &str, max: usize) -> Vec<String> {
    let all = v.get(key).and_then(Value::as_array).into_iter().flatten();
    all.filter_map(Value::as_str).filter(|s| is_id(s)).take(max).map(str::to_owned).collect()
}

/// Reads an answer from `origin`. The error is a sentence for a person.
pub fn read(origin: &Url, answer: &Value) -> Result<Descriptor, String> {
    if answer.get("api").and_then(Value::as_str) == Some("audio-engine") {
        return Ok(Descriptor {
            id: "xyz.tjrb.audio-engine".into(),
            name: "audio-engine".into(),
            kind: Kind::Daemon,
            status: None,
            version: text(answer, "version", 64),
            summary: Some("The audio engine the apps on this computer share. It has no view of its own here.".into()),
            views: Vec::new(),
            provides: vec!["engine".into()],
            daemons: Vec::new(),
            setup: None,
        });
    }
    let contract = answer.get("contract").and_then(Value::as_u64);
    if contract != Some(CONTRACT) {
        return Err(match contract {
            Some(n) => {
                format!("It speaks contract {n}, and this audio-shell speaks contract {CONTRACT}.")
            }
            None => "Its answer names no contract, so it is not an audio-shell app.".into(),
        });
    }
    let id = text(answer, "id", 128).filter(|s| is_id(s)).ok_or("Its answer has no usable id.")?;
    let name = text(answer, "name", 60).ok_or("Its answer has no usable name.")?;
    let mut views: Vec<View> = Vec::new();
    for v in answer.get("views").and_then(Value::as_array).into_iter().flatten().take(MAX_VIEWS) {
        let id = text(v, "id", 64).filter(|s| is_id(s)).ok_or("One of its views has no usable id.")?;
        if views.iter().any(|w| w.id == id) {
            return Err(format!("It has two views called {id}."));
        }
        let path = text(v, "url", 2048).ok_or_else(|| format!("Its view {id} has no address."))?;
        let url = origin.join(&path).map_err(|e| format!("Its view {id} has an address that can't be read: {e}."))?;
        // A view elsewhere would let one app put another site in the shell under its own name.
        if url.origin() != origin.origin() {
            return Err(format!("Its view {id} is at {}, not at the app's own address.", url.origin().ascii_serialization()));
        }
        views.push(View {
            name: text(v, "name", 60).unwrap_or_else(|| id.clone()),
            id,
            url: url.into(),
            width: v.get("width").and_then(Value::as_u64),
        });
    }
    let has = |id: &str| views.iter().any(|w| w.id == id);
    let mut daemons: Vec<Daemon> = Vec::new();
    for v in answer.get("daemons").and_then(Value::as_array).into_iter().flatten().take(MAX_DAEMONS) {
        let id = text(v, "id", 64).filter(|s| is_id(s)).ok_or("One of its daemons has no usable id.")?;
        if daemons.iter().any(|d| d.id == id) {
            return Err(format!("It has two daemons called {id}."));
        }
        daemons.push(Daemon {
            name: text(v, "name", 60).unwrap_or_else(|| id.clone()),
            id,
            status: status(v),
            summary: text(v, "summary", 300),
            provides: ids(v, "provides", 16),
            views: ids(v, "views", MAX_VIEWS).into_iter().filter(|id| has(id)).collect(),
        });
    }
    let setup = answer.get("setup").and_then(|v| {
        let view = text(v, "view", 64).filter(|id| has(id))?;
        let devices = text(v, "devices", 64).filter(|id| has(id));
        Some(Setup { needed: v.get("needed") == Some(&Value::Bool(true)), view, devices })
    });
    // A kind from a later contract is shown as an app: its views stay in reach.
    let kind = if answer.get("kind").and_then(Value::as_str) == Some("daemon") { Kind::Daemon } else { Kind::App };
    let mut provides = ids(answer, "provides", 16);
    // la7za's own answer came before `provides`.
    if provides.is_empty() && id == "xyz.tjrb.la7za" {
        provides.push("library".into());
    }
    Ok(Descriptor {
        id,
        name,
        kind,
        status: status(answer),
        version: text(answer, "version", 64),
        summary: text(answer, "summary", 300),
        views,
        provides,
        daemons,
        setup,
    })
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;
    use serde_json::json;

    fn origin() -> Url {
        Url::parse("http://127.0.0.1:7878/").unwrap()
    }

    #[test]
    fn reads_an_app_and_makes_its_views_absolute() {
        let d = read(
            &origin(),
            &json!({"contract": 1, "id": "xyz.tjrb.la7za", "name": "la7za", "version": "0.1.0",
            "views": [{"id": "library", "name": "Library", "url": "/?view=library&embed=1"},
                      {"id": "panel", "url": "/?view=panel", "width": 340}],
            "provides": ["library", 3, "a b"]}),
        )
        .unwrap();
        assert_eq!(d.views[0].url, "http://127.0.0.1:7878/?view=library&embed=1");
        assert_eq!((d.views[1].name.as_str(), d.views[1].width), ("panel", Some(340)));
        assert_eq!(d.provides, ["library"]);
        let older = json!({"contract": 1, "id": "xyz.tjrb.la7za", "name": "la7za"});
        assert_eq!(read(&origin(), &older).unwrap().provides, ["library"]);
    }

    #[test]
    fn a_view_must_be_at_the_apps_own_origin() {
        for url in ["https://evil.example/", "//evil.example/x", "javascript:alert(1)", "data:text/html,x", "http://127.0.0.1:9/"]
        {
            let got = read(&origin(), &json!({"contract": 1, "id": "a", "name": "A", "views": [{"id": "v", "url": url}]}));
            assert!(got.is_err(), "{url} was taken");
        }
    }

    #[test]
    fn refuses_what_is_not_an_app_with_a_reason() {
        assert!(read(&origin(), &json!({"ok": true})).unwrap_err().contains("no contract"));
        assert!(read(&origin(), &json!({"contract": 2, "id": "a", "name": "A"})).unwrap_err().contains("contract 2"));
        assert!(read(&origin(), &json!({"contract": 1, "id": "a b", "name": "A"})).is_err());
        assert!(read(&origin(), &json!({"contract": 1, "id": "a", "name": "A\nB"})).is_err());
        let twice = json!({"contract": 1, "id": "a", "name": "A", "views": [{"id": "v", "url": "/"}, {"id": "v", "url": "/2"}]});
        assert!(read(&origin(), &twice).unwrap_err().contains("two views"));
    }

    #[test]
    fn audio_engine_is_known_by_its_own_answer() {
        let d = read(&origin(), &json!({"api": "audio-engine", "protocol": 1})).unwrap();
        assert_eq!((d.kind, d.provides, d.views.len()), (Kind::Daemon, vec!["engine".to_string()], 0));
    }

    #[test]
    fn an_app_names_the_daemons_it_controls_and_its_setup() {
        let with = |more: Value| {
            let mut v = json!({"contract": 1, "id": "a", "name": "A", "views": [{"id": "main", "url": "/"}, {"id": "setup", "url": "/s"}]});
            v.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
            read(&origin(), &v)
        };
        let d = with(
            json!({"daemons": [{"id": "sadaf", "status": {"state": "off", "text": "Not installed."}, "views": ["setup", "gone"]}],
                            "setup": {"needed": true, "view": "setup", "devices": "main"}}),
        )
        .unwrap();
        assert_eq!((d.kind, d.daemons[0].name.as_str(), &d.daemons[0].views), (Kind::App, "sadaf", &vec!["setup".to_string()]));
        assert_eq!(d.daemons[0].status.as_ref().unwrap().state, Health::Off);
        assert_eq!(d.setup, Some(Setup { needed: true, view: "setup".into(), devices: Some("main".into()) }));
        // A setup at a view it doesn't have is none.
        assert_eq!(with(json!({"setup": {"needed": true, "view": "gone"}})).unwrap().setup, None);
        assert!(with(json!({"daemons": [{"id": "x"}, {"id": "x"}]})).is_err());
    }

    #[test]
    fn a_daemon_says_how_it_is_doing() {
        let with = |status: Value| {
            read(&origin(), &json!({"contract": 1, "id": "a", "name": "A", "kind": "daemon", "status": status})).unwrap()
        };
        let d = with(json!({"state": "warning", "text": "No speakers yet."}));
        assert_eq!((d.kind, d.status), (Kind::Daemon, Some(Status { state: Health::Warning, text: "No speakers yet.".into() })));
        for odd in
            [json!("ok"), json!({"state": "odd", "text": "x"}), json!({"state": "ok"}), json!({"state": "ok", "text": "a\nb"})]
        {
            assert_eq!(with(odd).status, None);
        }
        assert_eq!(read(&origin(), &json!({"contract": 1, "id": "a", "name": "A"})).unwrap().kind, Kind::App);
    }
}
