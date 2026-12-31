// SPDX-License-Identifier: MIT
//! The packages audio-shell can put on this computer: the ones it came with, a folder each on its shelf
//! (`packages` beside audio-shelld). Installing one copies its folder into the shell's own, where `run.rs`
//! finds an app and audio-engine finds its driver. A request names a package by its id and never by a path:
//! whoever holds the token can choose among what came with audio-shell, and can't bring a program of their own.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};

use serde::Serialize;
use serde_json::Value;

use crate::apps::Refusal;

/// audio-engine's driver, as a package. audio-shell tells the engine where its files are.
pub const SADAF: &str = "xyz.tjrb.sadaf";
/// The description in each package's folder.
pub const FILE: &str = "audio-shell.json";
/// The format of that description.
const FORMAT: u64 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    /// A server with a page, which the shell runs.
    App,
    /// Files audio-engine uses for its driver. Nothing in it is run by the shell.
    Driver,
}

/// What a package says of itself.
#[derive(Debug, Clone, PartialEq)]
pub struct About {
    pub id: String,
    pub name: String,
    pub summary: Option<String>,
    pub version: Option<String>,
    pub kind: Kind,
    /// Packages that are installed together with it.
    pub with: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    /// It came with audio-shell, and isn't on this computer's list yet.
    Offered,
    Installing,
    Installed,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
pub struct Shown {
    pub id: String,
    pub name: String,
    pub summary: Option<String>,
    pub version: Option<String>,
    pub kind: Kind,
    pub with: Vec<String>,
    /// Those of `with` that this audio-shell doesn't carry, such as a Mac's driver on Linux.
    pub missing: Vec<String>,
    pub state: State,
    /// audio-shell carries it, so it can be installed again after it was removed.
    pub carried: bool,
    /// audio-shell carries another build than the installed one.
    pub update: bool,
    pub problem: Option<String>,
}

pub(crate) fn line(v: &Value, key: &str, max: usize) -> Option<String> {
    let s = v.get(key)?.as_str()?.trim();
    (!s.is_empty() && s.chars().count() <= max && !s.chars().any(char::is_control)).then(|| s.to_owned())
}

/// An id is also the name of a folder.
fn is_id(s: &str) -> bool {
    !s.is_empty() && s.len() <= 128 && !s.starts_with('.') && s.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
}

/// Reads a description. The error is a sentence.
pub(crate) fn about(file: &Path) -> Result<(About, Value), String> {
    let say = |why: &str| format!("{} {why}", file.display());
    let bytes = std::fs::read(file).map_err(|e| say(&format!("can't be read: {e}.")))?;
    let v: Value = serde_json::from_slice(&bytes).map_err(|e| say(&format!("is not JSON: {e}.")))?;
    if v.get("audio_shell").and_then(Value::as_u64) != Some(FORMAT) {
        return Err(say("is of another format. The app or audio-shell is older than the other."));
    }
    let id = line(&v, "id", 128).filter(|s| is_id(s)).ok_or_else(|| say("has no usable id."))?;
    let name = line(&v, "name", 60).ok_or_else(|| say("has no usable name."))?;
    let kind = match v.get("kind").map(Value::as_str) {
        None | Some(Some("app")) => Kind::App,
        Some(Some("driver")) => Kind::Driver,
        Some(_) => return Err(say("is of a kind this audio-shell doesn't know.")),
    };
    let with = match v.get("with") {
        None => Some(Vec::new()),
        Some(w) => w.as_array().and_then(|a| a.iter().map(|i| i.as_str().filter(|s| is_id(s)).map(str::to_owned)).collect()),
    };
    let with = with.ok_or_else(|| say("has no usable \"with\"."))?;
    Ok((About { id, name, summary: line(&v, "summary", 300), version: line(&v, "version", 64), kind, with }, v))
}

/// The packages in a folder. Only a folder with the package's own id counts: another is still being copied.
fn inside(folder: &Path) -> BTreeMap<String, (About, Value)> {
    let folders = std::fs::read_dir(folder).into_iter().flatten().flatten();
    folders
        .filter_map(|f| {
            // One that can't be read is told about by the runner when it is installed, and isn't offered.
            let (a, v) = about(&f.path().join(FILE)).ok()?;
            (f.file_name() == *a.id).then(|| (a.id.clone(), (a, v)))
        })
        .collect()
}

/// Copies files and folders, and nothing else: a link could lead out of the package.
fn copy(from: &Path, to: &Path) -> Result<(), String> {
    let fail = |what: &Path, e: std::io::Error| format!("{} couldn't be copied: {e}.", what.display());
    std::fs::create_dir(to).map_err(|e| fail(to, e))?;
    for entry in std::fs::read_dir(from).map_err(|e| fail(from, e))? {
        let entry = entry.map_err(|e| fail(from, e))?;
        let (path, next) = (entry.path(), to.join(entry.file_name()));
        let kind = entry.file_type().map_err(|e| fail(&path, e))?;
        if kind.is_dir() {
            copy(&path, &next)?;
        } else if kind.is_file() {
            std::fs::copy(&path, &next).map_err(|e| fail(&path, e))?;
        } else {
            return Err(format!("{} is neither a file nor a folder, so the package wasn't installed.", path.display()));
        }
    }
    Ok(())
}

fn clear(folder: &Path) -> Result<(), String> {
    match std::fs::remove_dir_all(folder) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(format!("{} couldn't be removed: {e}.", folder.display())),
        _ => Ok(()),
    }
}

#[derive(Default)]
struct Work {
    /// What the install that is going puts in. Empty when none is.
    installing: BTreeSet<String>,
    failed: BTreeMap<String, String>,
}

pub struct Packages {
    shelf: PathBuf,
    /// Where installed ones are.
    here: PathBuf,
    work: Mutex<Work>,
}

impl Packages {
    /// `shelf` holds the ones audio-shell came with. It may be missing: then nothing is offered.
    pub fn new(shelf: PathBuf, home: &Path) -> Arc<Self> {
        Arc::new(Self { shelf, here: home.join("packages"), work: Mutex::default() })
    }

    /// Where a package is once it is installed.
    pub fn place(&self, id: &str) -> PathBuf {
        self.here.join(id)
    }

    fn work(&self) -> std::sync::MutexGuard<'_, Work> {
        self.work.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub fn all(&self) -> Vec<Shown> {
        let (offered, here) = (inside(&self.shelf), inside(&self.here));
        let work = self.work();
        let ids: BTreeSet<_> = offered.keys().chain(here.keys()).collect();
        ids.into_iter()
            .filter_map(|id| {
                let (new, now) = (offered.get(id), here.get(id));
                let (a, _) = now.or(new)?;
                let problem = work.failed.get(id).cloned();
                let state = match () {
                    () if work.installing.contains(id) => State::Installing,
                    () if problem.is_some() => State::Failed,
                    () if now.is_some() => State::Installed,
                    () => State::Offered,
                };
                Some(Shown {
                    id: a.id.clone(),
                    name: a.name.clone(),
                    summary: a.summary.clone(),
                    version: a.version.clone(),
                    kind: a.kind,
                    with: a.with.clone(),
                    missing: a.with.iter().filter(|w| !offered.contains_key(*w) && !here.contains_key(*w)).cloned().collect(),
                    state,
                    carried: new.is_some(),
                    update: new.zip(now).is_some_and(|(new, now)| new.1 != now.1),
                    problem,
                })
            })
            .collect()
    }

    /// Starts to install a package and the ones that come with it. The answer is their ids; `all` says how it goes.
    pub fn install(self: &Arc<Self>, id: &str) -> Result<Vec<String>, Refusal> {
        let (offered, here) = (inside(&self.shelf), inside(&self.here));
        if !offered.contains_key(id) {
            return Err(Refusal::Unknown);
        }
        let mut ids = Vec::new();
        let mut next = vec![id.to_owned()];
        while let Some(id) = next.pop() {
            let Some((a, _)) = offered.get(&id) else { continue };
            if ids.contains(&id) {
                continue;
            }
            next.extend(a.with.iter().filter(|w| here.get(*w).map(|h| &h.1) != offered.get(*w).map(|o| &o.1)).cloned());
            ids.push(id);
        }
        // Companions first: an app that starts finds what it came with.
        ids.reverse();
        {
            let mut work = self.work();
            if !work.installing.is_empty() {
                return Err(Refusal::Conflict("Another package is being installed. Wait until it is done.".into()));
            }
            work.installing = ids.iter().cloned().collect();
            for id in &ids {
                work.failed.remove(id);
            }
        }
        let (packages, list) = (self.clone(), ids.clone());
        tokio::task::spawn_blocking(move || {
            for id in list {
                let done = packages.put(&id);
                let mut work = packages.work();
                work.installing.remove(&id);
                if let Err(why) = done {
                    eprintln!("audio-shelld: {id}: {why}");
                    work.failed.insert(id, why);
                }
            }
        });
        Ok(ids)
    }

    /// Copies beside its place and then swaps it in, so nobody sees half of a package.
    fn put(&self, id: &str) -> Result<(), String> {
        let (to, new) = (self.place(id), self.here.join(format!("{id}.new")));
        std::fs::create_dir_all(&self.here).map_err(|e| format!("{} couldn't be made: {e}.", self.here.display()))?;
        clear(&new)?;
        copy(&self.shelf.join(id), &new).and_then(|()| self.swap(id, Some(&new), &to)).inspect_err(|_| {
            if let Err(e) = clear(&new) {
                eprintln!("audio-shelld: {e}");
            }
        })
    }

    /// Puts `new` in the place of what is there, or only takes that away.
    fn swap(&self, id: &str, new: Option<&Path>, to: &Path) -> Result<(), String> {
        let old = self.here.join(format!("{id}.old"));
        clear(&old)?;
        let had = to.exists();
        if had {
            std::fs::rename(to, &old).map_err(|e| format!("{} couldn't be replaced: {e}.", to.display()))?;
        }
        if let Some(new) = new
            && let Err(e) = std::fs::rename(new, to)
        {
            let back = if had { std::fs::rename(&old, to) } else { Ok(()) };
            let lost = back.err().map(|e| format!(" The one before is at {}: {e}.", old.display())).unwrap_or_default();
            return Err(format!("{} couldn't be put in its place: {e}.{lost}", to.display()));
        }
        clear(&old)
    }

    /// Takes a package off this computer. What its app kept (settings, recordings) stays, and so does a driver that
    /// was set up from it.
    pub fn remove(&self, id: &str) -> Result<(), Refusal> {
        if !inside(&self.here).contains_key(id) {
            return Err(Refusal::Unknown);
        }
        let mut work = self.work();
        if !work.installing.is_empty() {
            return Err(Refusal::Conflict("A package is being installed. Wait until it is done.".into()));
        }
        work.failed.remove(id);
        self.swap(id, None, &self.place(id)).map_err(Refusal::Store)
    }
}

/// Beside audio-shelld, where a release puts them.
pub fn shelf() -> PathBuf {
    let beside = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join("packages")));
    beside.unwrap_or_else(|| PathBuf::from("packages"))
}
