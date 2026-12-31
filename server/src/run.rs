// SPDX-License-Identifier: MIT
//! The apps on this computer that the shell runs itself: a folder each, as aui's toolbox packages them
//! (toolbox/GUIDE.md). Each app's server is a process of its own. The shell uses one that already answers,
//! or starts it and keeps it running, and it stops only what it started.

use std::collections::{BTreeMap, BTreeSet};
use std::io::Write;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant, SystemTime};

use serde::Serialize;
use serde_json::Value;
use tokio::process::Command;
use tokio::sync::watch;
use tokio::task::JoinSet;

use crate::apps::{Apps, Entry, Refusal, origin};
use crate::child::{Ours, REST, STEADY};

const LOOK_EVERY: Duration = Duration::from_secs(2);
const SLOW: Duration = Duration::from_secs(20);
/// The format of a package's description, audio-shell.json.
const FORMAT: u64 = 1;

pub struct Options {
    /// False: the packages are left alone.
    pub on: bool,
    /// The shell's own folder. `packages` in it holds the apps, each in a folder named by its id.
    pub home: PathBuf,
    /// Folders of packages elsewhere, such as the ones that applications carry.
    pub also: Vec<PathBuf>,
    /// The shell's own addresses, which each app lets show it.
    pub origins: Vec<String>,
    /// The address other devices reach the shell at. An app is shared there with its `share` words.
    pub share: Option<IpAddr>,
}

#[derive(Debug, Clone, PartialEq)]
struct Package {
    id: String,
    name: String,
    summary: Option<String>,
    program: PathBuf,
    /// The words that start it, with everything filled in.
    words: Vec<String>,
    port: u16,
    shared: bool,
    /// Where its server keeps the token its own page needs.
    token_file: Option<PathBuf>,
    /// When its description was written: a newer one is an update.
    written: SystemTime,
}

/// An app a person sent away, which is still on this computer.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Unused {
    pub id: String,
    pub name: String,
    pub summary: Option<String>,
}

/// How a packaged app stands, for the list.
#[derive(Debug, Clone)]
pub struct Running {
    pub entry: Entry,
    /// The shell started it, and stops it when it stops itself.
    pub ours: bool,
    /// Why it doesn't answer.
    pub problem: Option<String>,
    /// The token its own page needs, for a person on this computer alone.
    pub token: Option<String>,
}

#[derive(Debug, Clone, Default)]
struct How {
    ours: bool,
    problem: Option<String>,
}

#[derive(Default)]
struct State {
    here: BTreeMap<String, Package>,
    how: BTreeMap<String, How>,
    off: BTreeSet<String>,
}

pub struct Runner {
    options: Options,
    apps: Arc<Apps>,
    state: Mutex<State>,
    stop: watch::Sender<bool>,
    task: Mutex<Option<tokio::task::JoinHandle<()>>>,
}

fn line(v: &Value, key: &str, max: usize) -> Option<String> {
    let s = v.get(key)?.as_str()?.trim();
    (!s.is_empty() && s.chars().count() <= max && !s.chars().any(char::is_control)).then(|| s.to_owned())
}

fn words(v: &Value, key: &str) -> Option<Vec<String>> {
    v.get(key)?.as_array()?.iter().map(|w| w.as_str().map(str::to_owned)).collect()
}

/// `{data}/…` or `{config}/…`: where a program keeps its files on this system. The toolbox's windows read the
/// same (toolbox/juce/src/Server.cpp).
fn place(said: &str) -> Option<PathBuf> {
    let (root, rest) = said.strip_prefix('{')?.split_once("}/")?;
    let plain = Path::new(rest).components().all(|c| matches!(c, std::path::Component::Normal(_)));
    let home = PathBuf::from(std::env::var_os("HOME")?);
    let xdg = |name: &str, otherwise: &str| {
        std::env::var_os(name).map(PathBuf::from).filter(|p| p.is_absolute()).unwrap_or_else(|| home.join(otherwise))
    };
    let root = match root {
        "data" | "config" if cfg!(target_os = "macos") => home.join("Library/Application Support"),
        "data" => xdg("XDG_DATA_HOME", ".local/share"),
        "config" => xdg("XDG_CONFIG_HOME", ".config"),
        _ => return None,
    };
    plain.then(|| root.join(rest))
}

/// None when there is no token, or none that can be one: the app's page then says what it misses.
fn token_in(file: &Path) -> Option<String> {
    let text = std::fs::read_to_string(file).ok()?;
    let t = text.trim();
    (!t.is_empty() && t.len() <= 4096).then(|| t.to_owned())
}

/// Reads one package. The error is a sentence, for the shell's own output.
fn read(folder: &Path, share: Option<IpAddr>) -> Result<Package, String> {
    let file = folder.join("audio-shell.json");
    let say = |why: &str| format!("{} {why}", file.display());
    let bytes = std::fs::read(&file).map_err(|e| say(&format!("can't be read: {e}.")))?;
    let written = std::fs::metadata(&file).and_then(|m| m.modified()).map_err(|e| say(&format!("has no time: {e}.")))?;
    let v: Value = serde_json::from_slice(&bytes).map_err(|e| say(&format!("is not JSON: {e}.")))?;
    if v.get("audio_shell").and_then(Value::as_u64) != Some(FORMAT) {
        return Err(say("is of another format. The app or audio-shell is older than the other."));
    }
    let id = line(&v, "id", 128)
        .filter(|s| s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) && !s.starts_with('.'))
        .ok_or_else(|| say("has no usable id."))?;
    let name = line(&v, "name", 60).ok_or_else(|| say("has no usable name."))?;
    let server = v.get("server").ok_or_else(|| say("has no server."))?;
    let port = server.get("port").and_then(Value::as_u64).and_then(|p| u16::try_from(p).ok()).filter(|p| *p >= 1024);
    let port = port.ok_or_else(|| say("has no usable port."))?;
    let program = line(server, "program", 200)
        .filter(|p| !p.contains(['/', '\\']) && p != "." && p != "..")
        .ok_or_else(|| say("has no usable program."))?;
    let program = folder.join("bin").join(program);
    if !program.is_file() {
        return Err(format!("{} is not there.", program.display()));
    }
    let mut all = words(server, "run").ok_or_else(|| say("doesn't say how its server is run."))?;
    let mut shared = false;
    if share.is_some()
        && let Some(more) = words(server, "share").filter(|w| !w.is_empty())
    {
        all.extend(more);
        shared = true;
    }
    let token_file = match line(server, "token_file", 200) {
        Some(t) => Some(place(&t).ok_or_else(|| say("has no usable token_file."))?),
        None => None,
    };
    let files = folder.join("files");
    let address = share.map(|ip| ip.to_string()).unwrap_or_default();
    for w in &mut all {
        *w = w.replace("{port}", &port.to_string()).replace("{address}", &address).replace("{files}", &files.to_string_lossy());
    }
    Ok(Package { id, name, summary: line(&v, "summary", 300), program, words: all, port, shared, token_file, written })
}

impl Runner {
    pub fn start(options: Options, apps: Arc<Apps>) -> Result<Arc<Self>, String> {
        let file = options.home.join("off.json");
        let off = match std::fs::read(&file) {
            Ok(b) => serde_json::from_slice(&b)
                .map_err(|e| format!("{} can't be read as a list of apps: {e}. Fix it or move it away.", file.display()))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => BTreeSet::new(),
            Err(e) => return Err(format!("{} can't be opened: {e}.", file.display())),
        };
        let (stop, stopped) = watch::channel(false);
        let state = Mutex::new(State { off, ..State::default() });
        let runner = Arc::new(Self { options, apps, state, stop, task: Mutex::new(None) });
        let task = tokio::spawn(look(runner.clone(), stopped));
        *runner.task.lock().unwrap_or_else(PoisonError::into_inner) = Some(task);
        Ok(runner)
    }

    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// The packaged apps in use. `away` is a person on another device: they get the shared address.
    pub fn running(&self, away: bool) -> Vec<Running> {
        let s = self.state();
        let mut out = Vec::new();
        for p in s.here.values().filter(|p| !s.off.contains(&p.id)) {
            let how = s.how.get(&p.id).cloned().unwrap_or_default();
            let shared = self.options.share.filter(|_| away && p.shared && how.ours);
            let host =
                shared.map_or_else(|| "127.0.0.1".to_owned(), |ip| if ip.is_ipv6() { format!("[{ip}]") } else { ip.to_string() });
            let Ok(url) = origin(&format!("{host}:{}", p.port)) else { continue };
            let entry = Entry { id: p.id.clone(), url: url.into(), name: p.name.clone() };
            let token = p.token_file.as_deref().filter(|_| !away).and_then(token_in);
            out.push(Running { entry, ours: how.ours, problem: how.problem, token });
        }
        out
    }

    pub fn unused(&self) -> Vec<Unused> {
        let s = self.state();
        let here = s.here.values().filter(|p| s.off.contains(&p.id));
        here.map(|p| Unused { id: p.id.clone(), name: p.name.clone(), summary: p.summary.clone() }).collect()
    }

    /// Stops running this app, now and at the next start, until a person takes it back.
    pub fn send_away(&self, id: &str) -> Result<(), Refusal> {
        self.switch(id, |off| off.insert(id.to_owned()))
    }

    pub fn take_back(&self, id: &str) -> Result<(), Refusal> {
        self.switch(id, |off| off.remove(id))
    }

    fn switch(&self, id: &str, change: impl FnOnce(&mut BTreeSet<String>) -> bool) -> Result<(), Refusal> {
        let mut s = self.state();
        if !s.here.contains_key(id) {
            return Err(Refusal::Unknown);
        }
        let mut next = s.off.clone();
        change(&mut next);
        let file = self.options.home.join("off.json");
        let tmp = file.with_extension("json.new");
        serde_json::to_vec_pretty(&next)
            .map_err(std::io::Error::other)
            .and_then(|b| {
                let mut f = std::fs::File::create(&tmp)?;
                f.write_all(&b)?;
                f.sync_all()?;
                std::fs::rename(&tmp, &file)
            })
            .map_err(|e| Refusal::Store(format!("Which apps run couldn't be saved: {e}.")))?;
        s.off = next;
        Ok(())
    }

    /// Stops the ones the shell started, and waits for them. The others go on.
    pub async fn stop(&self) {
        let _ = self.stop.send(true); // no receiver: its task has ended already
        let task = self.task.lock().unwrap_or_else(PoisonError::into_inner).take();
        if let Some(t) = task
            && let Err(e) = t.await
        {
            eprintln!("audio-shelld: minding the apps failed: {e}");
        }
    }

    /// What is on this computer now. The first folder that has an app gives it.
    fn scan(&self) -> (BTreeMap<String, Package>, BTreeSet<String>) {
        let (mut here, mut wrong) = (BTreeMap::new(), BTreeSet::new());
        if !self.options.on {
            return (here, wrong);
        }
        let own = std::fs::read_dir(self.options.home.join("packages")).into_iter().flatten().flatten().map(|e| e.path());
        // Only a folder with the app's own id counts: one that is still being copied has another name.
        let named = |f: &Path, id: &str| f.file_name().is_some_and(|n| n == id);
        for (folder, own) in own.map(|f| (f, true)).chain(self.options.also.iter().flat_map(|f| carried(f)).map(|f| (f, false))) {
            if !folder.join("audio-shell.json").is_file() {
                continue;
            }
            match read(&folder, self.options.share) {
                Ok(p) if own && !named(&folder, &p.id) => {}
                Ok(p) => {
                    here.entry(p.id.clone()).or_insert(p);
                }
                Err(e) => {
                    wrong.insert(e);
                }
            }
        }
        (here, wrong)
    }

    fn wanted(&self, id: &str) -> Option<Package> {
        let s = self.state();
        s.here.get(id).filter(|_| !s.off.contains(id)).cloned()
    }

    /// It isn't in use: is it off this computer too?
    fn gone(&self, id: &str) -> bool {
        let mut s = self.state();
        s.how.remove(id);
        !s.here.contains_key(id)
    }

    fn say(&self, id: &str, how: How) {
        self.state().how.insert(id.to_owned(), how);
    }
}

/// The packages in the applications of one folder, such as /Applications.
fn carried(folder: &Path) -> Vec<PathBuf> {
    let apps = std::fs::read_dir(folder).into_iter().flatten().flatten().map(|e| e.path());
    apps.filter(|p| p.extension().is_some_and(|e| e == "app")).map(|p| p.join("Contents/Resources/package")).collect()
}

/// Where a Mac keeps applications. The toolbox's carry their package inside.
pub fn applications() -> Vec<PathBuf> {
    if !cfg!(target_os = "macos") {
        return Vec::new();
    }
    let own = std::env::var_os("HOME").map(|h| Path::new(&h).join("Applications"));
    std::iter::once(PathBuf::from("/Applications")).chain(own).collect()
}

/// Watches the folders, and minds each app in a task of its own, so that a slow one holds up no other.
async fn look(runner: Arc<Runner>, mut stopped: watch::Receiver<bool>) {
    let mut minded: JoinSet<String> = JoinSet::new();
    let mut names = BTreeSet::new();
    let mut said = BTreeSet::new();
    loop {
        let r = runner.clone();
        // The folders may be on a slow disk.
        if let Ok((here, wrong)) = tokio::task::spawn_blocking(move || r.scan()).await {
            for w in wrong.difference(&said) {
                eprintln!("audio-shelld: {w}");
            }
            said = wrong;
            let ids: Vec<_> = here.keys().cloned().collect();
            runner.state().here = here;
            while let Some(done) = minded.try_join_next() {
                if let Ok(id) = done {
                    names.remove(&id);
                }
            }
            for id in ids {
                if names.insert(id.clone()) {
                    minded.spawn(mind(runner.clone(), id, stopped.clone()));
                }
            }
        }
        tokio::select! {
            _ = tokio::time::sleep(LOOK_EVERY) => {}
            _ = stopped.wait_for(|s| *s) => break,
        }
    }
    while minded.join_next().await.is_some() {}
}

/// Keeps one app running, until it is gone from this computer. The answer is its id.
async fn mind(runner: Arc<Runner>, id: String, mut stopped: watch::Receiver<bool>) -> String {
    let mut ours: Option<(Ours, Package)> = None;
    let mut rest = REST.0;
    let mut again_at = Instant::now();
    let mut failed: Option<String> = None;
    loop {
        if let Some((o, _)) = &mut ours
            && let Some(why) = o.ended()
        {
            if o.since.elapsed() > STEADY {
                rest = REST.0;
            }
            failed = Some(why);
            again_at = Instant::now() + rest;
            rest = (rest * 2).min(REST.1);
            ours = None;
        }
        let wanted = runner.wanted(&id);
        // Sent away, taken off this computer, or updated.
        if ours.as_ref().is_some_and(|(_, p)| wanted.as_ref() != Some(p))
            && let Some((o, _)) = ours.take()
        {
            o.end().await;
            (failed, rest, again_at) = (None, REST.0, Instant::now());
        }
        let Some(p) = wanted else {
            if runner.gone(&id) {
                return id;
            }
            tokio::select! {
                _ = tokio::time::sleep(LOOK_EVERY / 4) => continue,
                _ = stopped.wait_for(|s| *s) => return id,
            }
        };
        let problem = match runner.apps.at_port(p.port).await {
            Some(Ok(d)) if d.id == p.id => {
                failed = None;
                None
            }
            // It has its door open already, and answers in a moment.
            Some(Err(_)) if ours.as_ref().is_some_and(|(o, _)| o.since.elapsed() < SLOW) => Some("Starting…".to_owned()),
            Some(other) => {
                let who = other.map_or_else(|_| "Another program".to_owned(), |d| d.name);
                Some(format!("{who} is at port {}, which {} needs.", p.port, p.name))
            }
            None => {
                if ours.is_none() && Instant::now() >= again_at {
                    let mut command = Command::new(&p.program);
                    command.args(&p.words).env("AUDIO_SHELL_ORIGINS", runner.options.origins.join(" "));
                    match Ours::start(command, &format!("{}: ", p.name)) {
                        Ok(o) => ours = Some((o, p.clone())),
                        Err(e) => {
                            failed = Some(e);
                            again_at = Instant::now() + rest;
                            rest = (rest * 2).min(REST.1);
                        }
                    }
                }
                Some(match (&failed, &ours) {
                    (Some(why), _) => format!("{why} audio-shell tries again by itself."),
                    (None, Some((o, _))) if o.since.elapsed() > SLOW => "It started, but it doesn't answer.".to_owned(),
                    _ => "Starting…".to_owned(),
                })
            }
        };
        let starting = ours.is_some() && problem.is_some();
        runner.say(&id, How { ours: ours.is_some(), problem });
        let wait = if starting { LOOK_EVERY / 8 } else { LOOK_EVERY };
        tokio::select! {
            _ = tokio::time::sleep(wait) => {}
            _ = stopped.wait_for(|s| *s) => break,
        }
    }
    if let Some((o, _)) = ours {
        o.end().await;
    }
    id
}
