// SPDX-License-Identifier: MIT
//! What a person chose for this computer's sound on the first run, and sadaf's install.
//!
//! audio-engine installs its own driver. The shell asks it to, with one right that the person allows
//! on audio-engine's own page. The right is kept in memory, and is given back when the install ends.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};
use std::time::Duration;

use reqwest::{Client, Method};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::sync::Notify;
use url::Url;

use crate::apps::Refusal;
use crate::engine::Engine;

const LOOK_EVERY: Duration = Duration::from_millis(500);
/// How many times in a row audio-engine may not answer. The system's audio restarts in the middle.
const MISSES: u32 = 30;
/// How long the right lasts if the shell can't give it back itself.
const LASTS_MS: u64 = 30 * 60 * 1000;

/// What plays this computer's sound.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Choice {
    /// The device in use now. dsper isn't used.
    Current,
    /// dsper, with a loopback or physical device that is there already.
    Device,
    /// dsper, with sadaf.
    Sadaf,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Stage {
    #[default]
    None,
    /// audio-engine's page waits for the person.
    Asking,
    Installing,
    Done,
    Denied,
    Cancelled,
    Failed,
}

/// sadaf's install, for the page.
#[derive(Debug, Clone, PartialEq, Default, Serialize)]
pub struct Install {
    pub stage: Stage,
    /// audio-engine's page for this request, and the two words it shows.
    pub link: Option<String>,
    pub words: Vec<String>,
    /// audio-engine's name for the step it is at.
    pub step: Option<String>,
    /// What went wrong, as a sentence.
    pub problem: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct Now {
    pub choice: Option<Choice>,
    /// Where dsper is looked for.
    pub dsper: Option<String>,
    pub install: Install,
}

#[derive(Serialize, Deserialize)]
struct Kept {
    choice: Choice,
}

pub struct Sound {
    file: PathBuf,
    dsper: Option<String>,
    engine: Arc<Engine>,
    client: Client,
    choice: Mutex<Option<Choice>>,
    install: Mutex<Install>,
    cancel: Notify,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn words(v: &Value, key: &str) -> Option<String> {
    let s: String = v.get(key)?.as_str()?.chars().filter(|c| !c.is_control()).take(300).collect();
    (!s.trim().is_empty()).then_some(s)
}

/// audio-engine's own error, as sentences.
fn said(v: &Value) -> String {
    let all: Vec<_> = ["sentence", "cause", "hint"].iter().filter_map(|k| words(v, k)).collect();
    if all.is_empty() { "audio-engine gave no reason.".into() } else { all.join(" ") }
}

/// Why a call to audio-engine failed.
enum Trouble {
    /// It didn't answer. It may in a moment.
    Away(String),
    /// It answered no.
    Refused(Value),
}

impl Trouble {
    fn sentence(self) -> String {
        match self {
            Self::Away(why) => format!("audio-engine doesn't answer: {why}."),
            Self::Refused(v) => said(&v),
        }
    }
}

/// How an install ended.
type End = (Stage, Option<String>);

impl Sound {
    pub fn open(home: &Path, dsper: Option<&Url>, engine: Arc<Engine>) -> Result<Arc<Self>, String> {
        let file = home.join("sound.json");
        let choice = match std::fs::read(&file) {
            Ok(bytes) => Some(
                serde_json::from_slice::<Kept>(&bytes)
                    .map_err(|e| {
                        format!("{} can't be read as the choice for sound: {e}. Fix it or move it away.", file.display())
                    })?
                    .choice,
            ),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(format!("{} can't be opened: {e}.", file.display())),
        };
        let client = Client::builder()
            .timeout(Duration::from_secs(5))
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .user_agent("audio-shell")
            .build()
            .map_err(|e| format!("The HTTP client didn't start: {e}."))?;
        Ok(Arc::new(Self {
            file,
            dsper: dsper.map(Url::to_string),
            engine,
            client,
            choice: Mutex::new(choice),
            install: Mutex::default(),
            cancel: Notify::new(),
        }))
    }

    pub fn now(&self) -> Now {
        Now { choice: *lock(&self.choice), dsper: self.dsper.clone(), install: lock(&self.install).clone() }
    }

    pub fn choose(&self, choice: Choice) -> Result<(), Refusal> {
        let mut now = lock(&self.choice);
        let tmp = self.file.with_extension("json.new");
        serde_json::to_vec_pretty(&Kept { choice })
            .map_err(std::io::Error::other)
            .and_then(|bytes| std::fs::write(&tmp, bytes))
            .and_then(|()| std::fs::rename(&tmp, &self.file))
            .map_err(|e| Refusal::Store(format!("The choice couldn't be saved: {e}.")))?;
        *now = Some(choice);
        Ok(())
    }

    async fn call(&self, method: Method, url: &str, token: Option<&str>, body: Option<Value>) -> Result<Value, Trouble> {
        let mut req = self.client.request(method, url);
        if let Some(t) = token {
            req = req.bearer_auth(t);
        }
        if let Some(b) = body {
            req = req.header("content-type", "application/json").body(b.to_string());
        }
        let away = |e: reqwest::Error| Trouble::Away(e.to_string());
        let answer = req.send().await.map_err(away)?;
        let ok = answer.status().is_success();
        let bytes = answer.bytes().await.map_err(away)?;
        let v = serde_json::from_slice(&bytes).unwrap_or(Value::Null); // an empty answer is a fine one
        if ok { Ok(v) } else { Err(Trouble::Refused(v)) }
    }

    /// Asks audio-engine for the right to install sadaf, and installs it once the person allows that.
    /// One that goes on already is left to go on.
    pub async fn install(self: &Arc<Self>) -> Result<(), Refusal> {
        let at = self.engine.now().url.ok_or_else(|| {
            Refusal::Conflict("audio-engine installs sadaf, and it isn't running yet. Try again in a moment.".into())
        })?;
        // A cancel that came as the last install ended is not for this one.
        let _ = tokio::time::timeout(Duration::ZERO, self.cancel.notified()).await;
        {
            let mut now = lock(&self.install);
            if matches!(now.stage, Stage::Asking | Stage::Installing) {
                return Ok(());
            }
            *now = Install { stage: Stage::Asking, ..Install::default() };
        }
        let ask = json!({"app": "xyz.tjrb.audio-shell", "label": "audio-shell", "name": "audio-shell sadaf install",
            "from": "audio-shell on this computer", "asks": ["driver:edit"], "lastsMs": LASTS_MS});
        let ticket = match self.call(Method::POST, &format!("{at}/api/v1/connect"), None, Some(ask)).await {
            Ok(t) => t,
            Err(e) => {
                let why = e.sentence();
                self.end((Stage::Failed, Some(why.clone())));
                return Err(Refusal::Unreachable(why));
            }
        };
        let get = |k: &str| ticket.get(k).and_then(Value::as_str).map(str::to_owned);
        // The page opens this link, so it must be audio-engine's own.
        let link = get("link").filter(|l| l.starts_with(&format!("{at}/")));
        let (Some(id), Some(secret), Some(link)) = (get("id"), get("secret"), link) else {
            let why = "audio-engine's answer can't be read. It may need an update.".to_owned();
            self.end((Stage::Failed, Some(why.clone())));
            return Err(Refusal::Unreachable(why));
        };
        {
            let mut now = lock(&self.install);
            now.link = Some(link);
            now.words = ticket["words"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect();
        }
        let me = self.clone();
        tokio::spawn(async move {
            let end = me.carry_out(&at, &id, &secret).await;
            me.end(end);
        });
        Ok(())
    }

    /// Stops an install that waits for the person. Past the password, audio-engine finishes it.
    pub fn cancel(&self) {
        if matches!(lock(&self.install).stage, Stage::Asking | Stage::Installing) {
            self.cancel.notify_one();
        }
    }

    fn end(&self, (mut stage, mut problem): End) {
        if stage == Stage::Done
            && let Err(Refusal::Store(why)) = self.choose(Choice::Sadaf)
        {
            (stage, problem) = (Stage::Failed, Some(format!("sadaf is installed. {why}")));
        }
        *lock(&self.install) = Install { stage, problem, ..Install::default() };
    }

    async fn carry_out(&self, at: &str, id: &str, secret: &str) -> End {
        let collect = format!("{at}/api/v1/connect/{id}/token");
        let mut missed = 0;
        let token = loop {
            tokio::select! {
                () = tokio::time::sleep(LOOK_EVERY) => {}
                () = self.cancel.notified() => return (Stage::Cancelled, None),
            }
            match self.call(Method::POST, &collect, None, Some(json!({"secret": secret}))).await {
                Ok(v) => match v["state"].as_str() {
                    Some("allowed") => match v["token"].as_str() {
                        Some(t) => break t.to_owned(),
                        None => return (Stage::Failed, Some("audio-engine allowed it, but gave no token.".into())),
                    },
                    Some("denied") => return (Stage::Denied, None),
                    _ => missed = 0,
                },
                Err(Trouble::Away(_)) if missed < MISSES => missed += 1,
                Err(e) => return (Stage::Failed, Some(e.sentence())),
            }
        };
        *lock(&self.install) = Install { stage: Stage::Installing, ..Install::default() };
        let end = self.put_in(at, &token).await;
        // It ends by itself within the half hour if this fails.
        if let Err(e) = self.call(Method::DELETE, &format!("{at}/api/v1/tokens/self"), Some(&token), None).await {
            eprintln!("audio-shelld: the right to install sadaf wasn't given back: {}", e.sentence());
        }
        end
    }

    async fn put_in(&self, at: &str, token: &str) -> End {
        let install = format!("{at}/api/v1/driver/install");
        match self.call(Method::POST, &install, Some(token), Some(json!({"reinstall": false}))).await {
            Ok(_) => {}
            // The same build is there and in use: nothing to do.
            Err(Trouble::Refused(v)) if v["id"] == "audio.driver.same" => return (Stage::Done, None),
            Err(e) => return (Stage::Failed, Some(e.sentence())),
        }
        let mut missed = 0;
        loop {
            tokio::select! {
                () = tokio::time::sleep(LOOK_EVERY) => {}
                () = self.cancel.notified() => {
                    // Too late to stop is no failure: the install goes on, and the page shows it.
                    if let Err(e) = self.call(Method::POST, &format!("{at}/api/v1/driver/cancel"), Some(token), None).await {
                        eprintln!("audio-shelld: sadaf's install wasn't cancelled: {}", e.sentence());
                    }
                }
            }
            let job = match self.call(Method::GET, &format!("{at}/api/v1/driver"), Some(token), None).await {
                Ok(v) => v["job"].clone(),
                Err(Trouble::Away(_)) if missed < MISSES => {
                    missed += 1;
                    continue;
                }
                Err(e) => return (Stage::Failed, Some(e.sentence())),
            };
            missed = 0;
            match job["state"].as_str() {
                Some("running") => lock(&self.install).step = words(&job, "step"),
                Some("done") => return (Stage::Done, None),
                Some("cancelled") => return (Stage::Cancelled, None),
                _ => return (Stage::Failed, Some(said(&job["error"]))),
            }
        }
    }
}
