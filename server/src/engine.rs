// SPDX-License-Identifier: MIT
//! audio-engine, the shell's audio server: the shell uses the one that runs on this computer, or
//! starts it and keeps it running. It is a program of its own, talked to over its API. None of its
//! code is here, and no sound passes through the shell.

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use serde::Serialize;
use serde_json::Value;
use tokio::process::Command;
use tokio::sync::watch;
use tokio::task::JoinHandle;

use crate::child::{Ours, REST, STEADY};
use crate::descriptor::{Health, Status};

pub const PROGRAM: &str = "audio-engined";
/// Its port when it wrote none down.
const PORT: u16 = 4191;
const LOOK_EVERY: Duration = Duration::from_secs(2);

/// How it is, for the page.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Now {
    pub status: Status,
    /// Where it answers, once it does.
    pub url: Option<String>,
    pub version: Option<String>,
    /// The shell started it, and stops it when it stops itself.
    pub ours: bool,
}

pub struct Options {
    /// Its program, or None when none was found.
    pub program: Option<PathBuf>,
    /// False: only one that already runs is used.
    pub start: bool,
    /// The folder where it writes down its port.
    pub home: Option<PathBuf>,
    /// Where the driver's package is once it is installed. It may come later: the engine looks each time it is asked.
    pub driver: Option<PathBuf>,
}

/// Its own rule for its folder: `$AE_HOME`, else Application Support on a Mac, else the XDG data folder.
pub fn default_home() -> Option<PathBuf> {
    let var = |k| std::env::var_os(k).filter(|v| !v.is_empty()).map(PathBuf::from);
    if let Some(h) = var("AE_HOME") {
        return Some(h);
    }
    if cfg!(target_os = "macos") {
        return var("HOME").map(|h| h.join("Library/Application Support/audio-engine"));
    }
    var("XDG_DATA_HOME").or_else(|| var("HOME").map(|h| h.join(".local/share"))).map(|d| d.join("audio-engine"))
}

/// Beside audio-shelld, where a release puts it, else on the PATH.
pub fn find() -> Option<PathBuf> {
    let beside = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.to_owned()));
    let path = std::env::var_os("PATH").unwrap_or_default();
    beside.into_iter().chain(std::env::split_paths(&path)).map(|d| d.join(PROGRAM)).find(|p| p.is_file())
}

fn status(state: Health, text: impl Into<String>) -> Status {
    Status { state, text: text.into() }
}

pub struct Engine {
    now: Mutex<Now>,
    stop: watch::Sender<bool>,
    task: Mutex<Option<JoinHandle<()>>>,
}

impl Engine {
    pub fn start(options: Options) -> Result<Arc<Self>, String> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(2))
            .redirect(reqwest::redirect::Policy::none())
            .no_proxy()
            .user_agent("audio-shell")
            .build()
            .map_err(|e| format!("The HTTP client didn't start: {e}."))?;
        let (stop, stopped) = watch::channel(false);
        let first = Now { status: status(Health::Off, "Looking for it."), url: None, version: None, ours: false };
        let engine = Arc::new(Self { now: Mutex::new(first), stop, task: Mutex::new(None) });
        let task = tokio::spawn(keep(engine.clone(), options, client, stopped));
        *engine.task.lock().unwrap_or_else(PoisonError::into_inner) = Some(task);
        Ok(engine)
    }

    pub fn now(&self) -> Now {
        self.now.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }

    fn say(&self, now: Now) {
        *self.now.lock().unwrap_or_else(PoisonError::into_inner) = now;
    }

    /// Stops the one the shell started, and waits for it. One that ran before the shell goes on.
    pub async fn stop(&self) {
        let _ = self.stop.send(true); // no receiver: its task has ended already
        let task = self.task.lock().unwrap_or_else(PoisonError::into_inner).take();
        if let Some(Err(e)) = match task {
            Some(t) => Some(t.await),
            None => None,
        } {
            eprintln!("audio-shelld: minding audio-engine failed: {e}");
        }
    }
}

/// Asks the engine at its written port, else at its usual one. The answer is where it is, and its version.
async fn ask(client: &reqwest::Client, home: Option<&Path>) -> Option<(String, Option<String>)> {
    let written = home
        .and_then(|h| std::fs::read(h.join("engine.json")).ok())
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| u16::try_from(v.get("port")?.as_u64()?).ok());
    let url = format!("http://127.0.0.1:{}", written.unwrap_or(PORT));
    // No answer is the everyday case of an engine that isn't running.
    let answer = client.get(format!("{url}/.well-known/audio-engine")).send().await.ok()?;
    let v: Value = serde_json::from_slice(&answer.bytes().await.ok()?).ok()?;
    let version = v.get("version").and_then(Value::as_str).map(|s| s.chars().take(64).collect());
    (v.get("api")?.as_str()? == "audio-engine").then_some((url, version))
}

/// One built in its own checkout has the driver that was built with it (audio-engine's scripts/build-driver.sh).
fn has_its_own_driver(program: &Path) -> bool {
    program.parent().and_then(Path::parent).is_some_and(|d| d.join("sadaf-driver/BUILD").is_file())
}

fn run(program: &Path, home: Option<&Path>, driver: Option<&Path>) -> Result<Ours, String> {
    let mut command = Command::new(program);
    command.arg("serve");
    if let Some(h) = home {
        command.arg("--home").arg(h);
    }
    if let Some(d) = driver.filter(|_| !has_its_own_driver(program)) {
        command.arg("--driver-dir").arg(d);
    }
    Ours::start(command, "") // it writes its own name before each line
}

async fn keep(engine: Arc<Engine>, options: Options, client: reqwest::Client, mut stopped: watch::Receiver<bool>) {
    let home = options.home.as_deref();
    let mut ours: Option<Ours> = None;
    let mut rest = REST.0;
    let mut again_at = Instant::now();
    let mut failed: Option<String> = None;
    loop {
        // Has the one started here ended?
        if let Some(why) = ours.as_mut().and_then(Ours::ended) {
            if ours.take().is_some_and(|o| o.since.elapsed() > STEADY) {
                rest = REST.0;
            }
            failed = Some(why);
            again_at = Instant::now() + rest;
            rest = (rest * 2).min(REST.1);
        }
        if let Some((url, version)) = ask(&client, home).await {
            failed = None;
            engine.say(Now { status: status(Health::Ok, "Running."), url: Some(url), version, ours: ours.is_some() });
        } else {
            if options.start
                && ours.is_none()
                && Instant::now() >= again_at
                && let Some(p) = &options.program
            {
                match run(p, home, options.driver.as_deref()) {
                    Ok(o) => ours = Some(o),
                    Err(e) => {
                        failed = Some(e);
                        again_at = Instant::now() + rest;
                        rest = (rest * 2).min(REST.1);
                    }
                }
            }
            let status = match (&failed, &ours, &options.program) {
                (Some(why), ..) => status(Health::Warning, format!("{why} audio-shell tries again by itself.")),
                (None, Some(o), _) if o.since.elapsed() > Duration::from_secs(20) => {
                    status(Health::Warning, "It started, but it doesn't answer.")
                }
                (None, Some(_), _) => status(Health::Ok, "Starting…"),
                (None, None, _) if !options.start => {
                    status(Health::Off, "Not running. audio-shell was started with --no-engine, so it doesn't start it.")
                }
                (None, None, _) => status(
                    Health::Warning,
                    format!("Not found. Put {PROGRAM} beside audio-shelld, or start audio-shelld with --engine PATH."),
                ),
            };
            engine.say(Now { status, url: None, version: None, ours: ours.is_some() });
        }
        // Quick while it starts, so the page doesn't wait for it.
        let wait = if ours.is_some() && engine.now().url.is_none() { LOOK_EVERY / 8 } else { LOOK_EVERY };
        tokio::select! {
            _ = tokio::time::sleep(wait) => {}
            _ = stopped.wait_for(|s| *s) => break,
        }
    }
    if let Some(o) = ours {
        o.end().await;
    }
}
