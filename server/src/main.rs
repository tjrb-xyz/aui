// SPDX-License-Identifier: MIT
//! `audio-shelld`: see `--help`.

use std::io::Write;
use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::Arc;

use audio_shelld::apps::{Apps, is_tailnet, origin};
use audio_shelld::engine::{self, Engine};
use audio_shelld::http::{Shell, router};
use audio_shelld::packages::{self, Packages};
use audio_shelld::run::{self, Runner};
use audio_shelld::sound::Sound;
use tokio::net::TcpListener;

const HELP: &str = "audio-shelld: the apps you connected, in one window

  --port PORT        8475 by default
  --listen IP        also answer at this machine's Tailscale address (100.x.y.z), for your other devices
  --allow-host NAME  another name people reach it by, such as studio.tail1234.ts.net (repeatable)
  --home DIR         where the token, the list of apps and the choice for sound are kept (~/.config/audio-shell)
  --engine PATH      audio-engine's program, audio-engined. Without it, the one beside audio-shelld or on the
                     PATH. audio-shell uses an engine that already runs, and starts one otherwise
  --no-engine        never start audio-engine
  --engine-home DIR  audio-engine's own folder, when it isn't the usual one
  --dsper HOST:PORT  where to look for dsper on the first run (127.0.0.1:8480)
  --packages DIR     the packages it can install, a folder each: otherwise `packages` beside audio-shelld
  --no-apps          don't run the apps on this computer: only use the ones that run already

Apps made with aui's toolbox are in HOME/packages, one folder each, or inside applications on a Mac. Each runs
as a server of its own. With --listen, each is also shared at that address, with its own token.";

struct Options {
    port: u16,
    listen: Option<IpAddr>,
    names: Vec<String>,
    home: PathBuf,
    engine: engine::Options,
    dsper: String,
    apps: bool,
    shelf: PathBuf,
}

fn options(mut args: impl Iterator<Item = String>) -> Result<Option<Options>, String> {
    let (mut port, mut listen, mut names, mut home) = (8475, None, Vec::new(), None);
    let (mut program, mut start_engine, mut engine_home) = (None, true, None);
    let mut dsper = "127.0.0.1:8480".to_owned();
    let (mut apps, mut shelf) = (true, None);
    while let Some(flag) = args.next() {
        if flag == "--help" || flag == "-h" {
            return Ok(None);
        }
        if flag == "--no-engine" {
            start_engine = false;
            continue;
        }
        if flag == "--no-apps" {
            apps = false;
            continue;
        }
        let known = ["--port", "--listen", "--allow-host", "--home", "--engine", "--engine-home", "--dsper", "--packages"];
        if !known.contains(&flag.as_str()) {
            return Err(format!("{flag} is not a flag audio-shelld knows. See --help."));
        }
        let value = args.next().ok_or_else(|| format!("{flag} needs a value."))?;
        match flag.as_str() {
            "--port" => port = value.parse().map_err(|_| format!("{value} is not a port."))?,
            "--listen" => {
                let ip: IpAddr = value.parse().map_err(|_| format!("{value} is not an IP address."))?;
                // Tailscale encrypts what goes over it. Anywhere else the token would cross in the clear.
                if !is_tailnet(ip) {
                    return Err(format!(
                        "{ip} is not a Tailscale address. audio-shell speaks plain HTTP for now, so it answers only on this computer and your tailnet."
                    ));
                }
                listen = Some(ip);
            }
            "--allow-host" => names.push(value.to_ascii_lowercase()),
            "--engine" => {
                let p = PathBuf::from(&value);
                if !p.is_file() {
                    return Err(format!("There is no program at {value}."));
                }
                program = Some(p);
            }
            "--engine-home" => engine_home = Some(PathBuf::from(value)),
            "--dsper" => dsper = value,
            "--packages" => shelf = Some(PathBuf::from(value)),
            _ => home = Some(PathBuf::from(value)),
        }
    }
    let home = match home {
        Some(h) => h,
        None => std::env::var_os("XDG_CONFIG_HOME")
            .filter(|v| !v.is_empty())
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|h| Path::new(&h).join(".config")))
            .ok_or("Neither HOME nor XDG_CONFIG_HOME is set. Give --home DIR.")?
            .join("audio-shell"),
    };
    // The programs it starts are told of folders in it, and may run in another place.
    let home = std::path::absolute(&home).map_err(|e| format!("{} is no usable folder: {e}.", home.display()))?;
    let shelf = shelf.unwrap_or_else(packages::shelf);
    let engine = engine::Options {
        program: program.or_else(engine::find),
        start: start_engine,
        home: engine_home.or_else(engine::default_home),
        driver: Some(home.join("packages").join(packages::SADAF).join("files")),
    };
    Ok(Some(Options { port, listen, names, home, engine, dsper, apps, shelf }))
}

/// The token in `home`, made on the first start, readable by its owner alone.
fn token(home: &Path) -> Result<String, String> {
    let file = home.join("token");
    let say = |e: std::io::Error| format!("{} can't be used: {e}.", file.display());
    match std::fs::read_to_string(&file) {
        Ok(t) if t.trim().len() >= 32 => return Ok(t.trim().to_owned()),
        Ok(_) => {
            return Err(format!("{} holds no token. Remove it, and the next start makes one.", file.display()));
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
        Err(e) => return Err(say(e)),
    }
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|e| format!("The system gave no random bytes: {e}."))?;
    let made: String = bytes.iter().map(|b| format!("{b:02x}")).collect();
    let mut open = std::fs::OpenOptions::new();
    open.write(true).create_new(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut open, 0o600);
    open.open(&file).and_then(|mut f| f.write_all(made.as_bytes())).map_err(say)?;
    Ok(made)
}

async fn run(o: Options) -> Result<(), String> {
    std::fs::create_dir_all(&o.home).map_err(|e| format!("{} can't be made: {e}.", o.home.display()))?;
    let token = token(&o.home)?;
    let dsper = origin(&o.dsper)?;
    let apps = Arc::new(Apps::open(&o.home, Some(dsper.clone()))?);
    let mut doors = Vec::new();
    let mut port = o.port;
    for ip in std::iter::once(IpAddr::V4(Ipv4Addr::LOCALHOST)).chain(o.listen) {
        let at = SocketAddr::new(ip, port);
        let door = TcpListener::bind(at).await.map_err(|e| format!("audio-shell can't answer at {at}: {e}."))?;
        port = door.local_addr().map_err(|e| e.to_string())?.port();
        doors.push((door, SocketAddr::new(ip, port)));
    }
    let mut hosts = vec![format!("localhost:{port}")];
    hosts.extend(doors.iter().map(|(_, at)| at.to_string()));
    // A name may come with a port of its own, or with none behind `tailscale serve`.
    hosts.extend(o.names.iter().flat_map(|n| [n.clone(), format!("{n}:{port}")]));
    let engine = Engine::start(o.engine)?;
    let sound = Sound::open(&o.home, Some(&dsper), engine.clone())?;
    let mut origins: Vec<String> = hosts.iter().filter(|h| h.contains(':')).map(|h| format!("http://{h}")).collect();
    origins.extend(o.names.iter().map(|n| format!("https://{n}")));
    let also = run::applications();
    let packages = Packages::new(o.shelf, &o.home);
    let runner = Runner::start(run::Options { on: o.apps, home: o.home, also, origins, share: o.listen }, apps.clone())?;
    let shell = router(Arc::new(Shell {
        apps,
        engine: engine.clone(),
        runner: runner.clone(),
        packages,
        sound,
        token: token.clone(),
        hosts,
    }));
    for (_, at) in &doors {
        println!("audio-shell on http://{at}/#token={token}");
    }
    let mut serving = tokio::task::JoinSet::new();
    for (door, _) in doors {
        let shell = shell.clone();
        serving.spawn(async move { axum::serve(door, shell).await });
    }
    let done = tokio::select! {
        done = serving.join_next() => Err(format!("audio-shell stopped answering: {done:?}")),
        stop = told_to_stop() => stop.map_err(|e| e.to_string()),
    };
    tokio::join!(engine.stop(), runner.stop());
    done
}

/// Ctrl-C, or the system's own way to end a program.
async fn told_to_stop() -> std::io::Result<()> {
    #[cfg(unix)]
    {
        let mut term = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
        tokio::select! {
            got = tokio::signal::ctrl_c() => got,
            _ = term.recv() => Ok(()),
        }
    }
    #[cfg(not(unix))]
    tokio::signal::ctrl_c().await
}

#[tokio::main]
async fn main() -> ExitCode {
    let done = match options(std::env::args().skip(1)) {
        Ok(Some(o)) => run(o).await,
        Ok(None) => {
            println!("{HELP}");
            Ok(())
        }
        Err(e) => Err(e),
    };
    match done {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("audio-shelld: {e}");
            ExitCode::FAILURE
        }
    }
}
