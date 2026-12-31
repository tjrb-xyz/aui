// SPDX-License-Identifier: MIT
//! The apps a person connected: their addresses, kept in one file, and what each says now.

use std::io::Write;
use std::net::IpAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::Mutex;
use url::{Host, Url};

use crate::descriptor::{self, Descriptor};
use crate::run::Running;

const TIMEOUT: Duration = Duration::from_secs(4);
const MAX_ANSWER: usize = 256 * 1024;
const MAX_APPS: usize = 64;

/// One connected app, as kept on disk.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Entry {
    pub id: String,
    pub url: String,
    pub name: String,
}

impl Entry {
    /// Names this app at this address, `id@host:port`: one app may be connected from several servers.
    pub(crate) fn key(&self) -> String {
        let at = Url::parse(&self.url).ok().and_then(|u| Some(format!("{}:{}", u.host_str()?, u.port_or_known_default()?)));
        format!("{}@{}", self.id, at.as_deref().unwrap_or(&self.url))
    }

    /// The other one is on this computer, at the same port.
    fn is_at_the_port_of(&self, other: &Self) -> bool {
        let port = |e: &Self| Url::parse(&e.url).ok().map(|u| (u.port_or_known_default(), place(&u)));
        let (Some((mine, _)), Some((its, at))) = (port(self), port(other)) else { return false };
        mine == its && at == Place::ThisComputer
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Place {
    ThisComputer,
    Tailnet,
    Elsewhere,
}

/// One connected app, as it is now.
#[derive(Debug, Serialize)]
pub struct Shown {
    /// The app and its address together: what the API calls this entry.
    pub key: String,
    pub id: String,
    pub url: String,
    pub name: String,
    pub place: Place,
    /// False for plain http outside this computer and the tailnet: others on the way can read it.
    pub private: bool,
    /// It is on this computer in a package, and the shell keeps it running.
    pub packaged: bool,
    /// The shell started the one that runs now.
    pub ours: bool,
    pub app: Option<Descriptor>,
    /// Why `app` is missing, as a sentence.
    pub problem: Option<String>,
    /// The token the app's own page needs. The shell's page hands it to that page and to no other.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub token: Option<String>,
}

#[derive(Debug, PartialEq)]
pub enum Refusal {
    /// The address can't be one.
    Bad(String),
    /// It is connected already, or the list is full.
    Conflict(String),
    /// The app didn't answer as one.
    Unreachable(String),
    Unknown,
    /// The list couldn't be kept.
    Store(String),
}

pub fn is_tailnet(ip: IpAddr) -> bool {
    match ip.to_canonical() {
        IpAddr::V4(v) => v.octets()[0] == 100 && (v.octets()[1] & 0xC0) == 64,
        IpAddr::V6(v) => v.segments()[..3] == [0xfd7a, 0x115c, 0xa1e0],
    }
}

pub fn place(url: &Url) -> Place {
    let ip = match url.host() {
        Some(Host::Ipv4(v)) => IpAddr::V4(v),
        Some(Host::Ipv6(v)) => IpAddr::V6(v),
        Some(Host::Domain("localhost")) => return Place::ThisComputer,
        Some(Host::Domain(d)) if d.trim_end_matches('.').ends_with(".ts.net") => {
            return Place::Tailnet;
        }
        _ => return Place::Elsewhere,
    };
    if ip.to_canonical().is_loopback() {
        Place::ThisComputer
    } else if is_tailnet(ip) {
        Place::Tailnet
    } else {
        Place::Elsewhere
    }
}

/// An app's address as a person types it: `127.0.0.1:7878`, or a whole URL. Only the origin counts.
pub fn origin(typed: &str) -> Result<Url, String> {
    let typed = typed.trim();
    let full = if typed.contains("://") { typed.to_owned() } else { format!("http://{typed}") };
    let url = Url::parse(&full).map_err(|e| format!("That address can't be read: {e}."))?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("An app's address starts with http:// or https://.".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("Leave the name and password out of the address.".into());
    }
    url.join("/").map_err(|e| format!("That address can't be read: {e}."))
}

pub struct Apps {
    file: PathBuf,
    list: Mutex<Vec<Entry>>,
    /// Connected by itself while no list was kept yet: dsper, whose setup is the first thing to do.
    first: Option<Url>,
    client: reqwest::Client,
}

impl Apps {
    /// `first` is the app to look for until a person has a list of their own.
    pub fn open(home: &Path, first: Option<Url>) -> Result<Self, String> {
        let file = home.join("apps.json");
        let list = match std::fs::read(&file) {
            Ok(bytes) => serde_json::from_slice(&bytes)
                .map_err(|e| format!("{} can't be read as the list of apps: {e}. Fix it or move it away.", file.display()))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Vec::new(),
            Err(e) => return Err(format!("{} can't be opened: {e}.", file.display())),
        };
        let client = reqwest::Client::builder()
            .timeout(TIMEOUT)
            // An app answers for itself: a redirect would ask a server the person didn't name.
            .redirect(reqwest::redirect::Policy::none())
            // Asked directly: a proxy can't reach this computer or the tailnet.
            .no_proxy()
            .user_agent("audio-shell")
            .build()
            .map_err(|e| format!("The HTTP client didn't start: {e}."))?;
        Ok(Self { file, list: Mutex::new(list), first, client })
    }

    /// Asks an address what app is there.
    async fn ask(&self, origin: &Url) -> Result<Descriptor, String> {
        for path in descriptor::PATHS {
            let url = origin.join(path).map_err(|e| e.to_string())?;
            let mut answer = self.client.get(url).send().await.map_err(|e| {
                if e.is_timeout() {
                    format!("{} didn't answer within {} seconds.", origin, TIMEOUT.as_secs())
                } else {
                    format!("Nothing answered at {origin}. Is the app running?")
                }
            })?;
            if !answer.status().is_success() {
                continue;
            }
            let mut body = Vec::new();
            while let Some(part) = answer.chunk().await.map_err(|e| format!("{origin} stopped answering: {e}."))? {
                if body.len() + part.len() > MAX_ANSWER {
                    return Err(format!("{origin} sent more than an app's description holds."));
                }
                body.extend_from_slice(&part);
            }
            // A page server may answer every path with its page. That is not this path's answer.
            let Ok(value) = serde_json::from_slice::<Value>(&body) else {
                continue;
            };
            return descriptor::read(origin, &value);
        }
        Err(format!("{origin} answers, but it doesn't say it is an audio-shell app."))
    }

    /// What answers at a port of this computer: None when nothing does.
    pub(crate) async fn at_port(&self, port: u16) -> Option<Result<Descriptor, String>> {
        let url = origin(&format!("127.0.0.1:{port}")).ok()?;
        // A program that listens but is slow to answer is there all the same.
        let at = std::net::SocketAddr::from((std::net::Ipv4Addr::LOCALHOST, port));
        tokio::time::timeout(TIMEOUT, tokio::net::TcpStream::connect(at)).await.ok()?.ok()?;
        Some(self.ask(&url).await)
    }

    async fn show(&self, e: Entry) -> Shown {
        let key = e.key();
        let (place, private, asked) = match Url::parse(&e.url) {
            Ok(u) => {
                let p = place(&u);
                (p, p != Place::Elsewhere || u.scheme() == "https", self.ask(&u).await)
            }
            Err(err) => (Place::Elsewhere, false, Err(format!("Its address can't be read: {err}."))),
        };
        let (app, problem) = match asked {
            // The address may hold another app by now: say so, never show it under the old name.
            Ok(d) if d.id != e.id => {
                (None, Some(format!("{} is at this address now. Remove this app and connect it again.", d.name)))
            }
            Ok(d) => (Some(d), None),
            Err(why) => (None, Some(why)),
        };
        Shown {
            key,
            name: app.as_ref().map_or(e.name, |d| d.name.clone()),
            id: e.id,
            url: e.url,
            place,
            private,
            packaged: false,
            ours: false,
            app,
            problem,
            token: None,
        }
    }

    /// Every app, each asked now, side by side: the ones the shell runs, then the connected ones.
    pub async fn all(self: &std::sync::Arc<Self>, running: Vec<Running>) -> Vec<Shown> {
        self.look_for_the_first().await;
        let mut list = self.list.lock().await.clone();
        // One that was connected by hand before the shell ran it is the same app.
        list.retain(|e| !running.iter().any(|r| r.entry.id == e.id && r.entry.is_at_the_port_of(e)));
        let mut asks = Vec::new();
        for r in running {
            let apps = self.clone();
            asks.push(tokio::spawn(async move {
                let shown = apps.show(r.entry).await;
                // The runner knows more about why than "nothing answered".
                let problem = if shown.app.is_none() { r.problem.or(shown.problem) } else { None };
                // Only for the app itself: another program at its port gets nothing.
                let token = r.token.filter(|_| shown.app.is_some());
                Shown { packaged: true, ours: r.ours, problem, token, ..shown }
            }));
        }
        for e in list {
            let apps = self.clone();
            asks.push(tokio::spawn(async move { apps.show(e).await }));
        }
        let mut out = Vec::with_capacity(asks.len());
        for a in asks {
            match a.await {
                Ok(shown) => out.push(shown),
                Err(e) => eprintln!("audio-shelld: asking an app failed: {e}"),
            }
        }
        out
    }

    /// On the first run there is no list. Once there is one, even an empty one, it is the person's.
    async fn look_for_the_first(&self) {
        let Some(url) = self.first.as_ref().filter(|_| !self.file.exists()) else { return };
        match self.add(url.as_str()).await {
            // Not there yet, or another window's question connected it a moment ago.
            Ok(_) | Err(Refusal::Unreachable(_) | Refusal::Conflict(_)) => {}
            Err(e) => eprintln!("audio-shelld: {url} wasn't connected: {e:?}"),
        }
    }

    pub async fn add(&self, typed: &str) -> Result<Entry, Refusal> {
        let url = origin(typed).map_err(Refusal::Bad)?;
        let d = self.ask(&url).await.map_err(Refusal::Unreachable)?;
        let mut list = self.list.lock().await;
        if let Some(e) = list.iter().find(|e| e.url == url.as_str()) {
            return Err(Refusal::Conflict(format!("{} is connected already, at {}.", e.name, e.url)));
        }
        if list.len() >= MAX_APPS {
            return Err(Refusal::Conflict(format!("audio-shell holds {MAX_APPS} apps. Remove one first.")));
        }
        let entry = Entry { id: d.id, url: url.into(), name: d.name };
        let mut next = list.clone();
        next.push(entry.clone());
        self.keep(&next)?;
        *list = next;
        Ok(entry)
    }

    pub async fn remove(&self, key: &str) -> Result<(), Refusal> {
        let mut list = self.list.lock().await;
        let next: Vec<_> = list.iter().filter(|e| e.key() != key).cloned().collect();
        if next.len() == list.len() {
            return Err(Refusal::Unknown);
        }
        self.keep(&next)?;
        *list = next;
        Ok(())
    }

    /// Writes the list beside the old one, then swaps it in, so a crash leaves one whole list.
    fn keep(&self, list: &[Entry]) -> Result<(), Refusal> {
        let tmp = self.file.with_extension("json.new");
        serde_json::to_vec_pretty(list)
            .map_err(std::io::Error::other)
            .and_then(|bytes| {
                let mut f = std::fs::File::create(&tmp)?;
                f.write_all(&bytes)?;
                f.sync_all()?;
                std::fs::rename(&tmp, &self.file)
            })
            .map_err(|e| Refusal::Store(format!("The list of apps couldn't be saved: {e}.")))
    }
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    #[test]
    fn an_address_is_its_origin() {
        assert_eq!(origin(" 127.0.0.1:7878 ").unwrap().as_str(), "http://127.0.0.1:7878/");
        assert_eq!(origin("https://studio.tail1234.ts.net/x?y#z").unwrap().as_str(), "https://studio.tail1234.ts.net/");
        for bad in ["", "file:///etc/passwd", "http://me:pw@host/", "http://"] {
            assert!(origin(bad).is_err(), "{bad} was taken");
        }
    }

    #[test]
    fn where_an_app_is() {
        let at = |s: &str| place(&Url::parse(s).unwrap());
        assert_eq!(at("http://localhost:1/"), Place::ThisComputer);
        assert_eq!(at("http://[::1]:1/"), Place::ThisComputer);
        assert_eq!(at("http://100.64.0.1/"), Place::Tailnet);
        assert_eq!(at("http://100.127.255.254/"), Place::Tailnet);
        assert_eq!(at("http://[fd7a:115c:a1e0::5]/"), Place::Tailnet);
        assert_eq!(at("https://studio.tail1234.ts.net/"), Place::Tailnet);
        assert_eq!(at("http://100.128.0.1/"), Place::Elsewhere);
        assert_eq!(at("http://192.168.1.4/"), Place::Elsewhere);
        assert_eq!(at("https://ts.net.example.com/"), Place::Elsewhere);
    }
}
