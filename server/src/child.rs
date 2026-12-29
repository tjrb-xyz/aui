// SPDX-License-Identifier: MIT
//! A program the shell started: audio-engine, or an app's own server. It runs beside the shell, and the
//! shell only listens to its error output and ends it.

use std::process::Stdio;
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};

/// How long one that ends is left alone, doubled each time it ends early, up to the last.
pub const REST: (Duration, Duration) = (Duration::from_secs(1), Duration::from_secs(60));
/// One that ran this long was fine: the next rest is short again.
pub const STEADY: Duration = Duration::from_secs(60);
const STOP_WITHIN: Duration = Duration::from_secs(5);

pub struct Ours {
    child: Child,
    pub since: Instant,
    /// The last line it wrote on its error output.
    last: Arc<Mutex<String>>,
}

impl Ours {
    /// `before` goes in front of each line it writes, in the shell's own output.
    pub fn start(mut command: Command, before: &str) -> Result<Self, String> {
        let mut child = command
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| format!("{} didn't start: {e}.", command.as_std().get_program().display()))?;
        let last = Arc::new(Mutex::new(String::new()));
        if let Some(err) = child.stderr.take() {
            let (last, before) = (last.clone(), before.to_owned());
            tokio::spawn(async move {
                let mut lines = BufReader::new(err).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    eprintln!("{before}{line}");
                    let line: String = line.chars().filter(|c| !c.is_control()).take(160).collect();
                    if !line.trim().is_empty() {
                        *last.lock().unwrap_or_else(PoisonError::into_inner) = line;
                    }
                }
            });
        }
        Ok(Self { child, since: Instant::now(), last })
    }

    /// Why it ended, as a sentence, or None while it runs.
    pub fn ended(&mut self) -> Option<String> {
        let how = match self.child.try_wait() {
            Ok(None) => return None,
            Ok(Some(s)) => format!(" ({s})"),
            Err(_) => String::new(),
        };
        let last = self.last.lock().unwrap_or_else(PoisonError::into_inner).clone();
        Some(if last.is_empty() { format!("It stopped{how}.") } else { format!("It stopped{how}: {last}") })
    }

    /// Asks it to end, so that it closes its devices and files, and insists after a while.
    pub async fn end(mut self) {
        if let Some(pid) = self.child.id() {
            let asked = Command::new("kill").args(["-INT", &pid.to_string()]).status().await;
            if asked.is_ok_and(|s| s.success()) && tokio::time::timeout(STOP_WITHIN, self.child.wait()).await.is_ok() {
                return;
            }
        }
        if let Err(e) = self.child.kill().await {
            eprintln!("audio-shelld: a program it started didn't stop: {e}");
        }
    }
}
