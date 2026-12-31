// SPDX-License-Identifier: MIT
//! audio-shell's server. It keeps the list of apps a person connected and serves the page that
//! shows them. It touches no audio: that is audio-engine's (aui-docs/SHELL.md).

pub mod apps;
mod child;
pub mod descriptor;
pub mod engine;
pub mod http;
pub mod packages;
pub mod run;
pub mod sound;
