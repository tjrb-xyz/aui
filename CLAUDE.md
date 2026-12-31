# CLAUDE.md — aui

aui is the shared UI kit of the mazika apps: one design language, one set of theme tokens and one set of parts for mazika, la7za, audio-engine's optional UI, synthctrlr and whatever app comes next. It is fresh code under the MIT licence, only inspired by audio-ui; none of the fork's code or text is reused.

**aui is becoming audio-shell** (the owner, 2026-12-29): the kit, plus a shell that connects the apps, with its own server. `aui-docs/SHELL.md` is the architecture and the steps.

## Authority
1. The owner's words: `aui-docs/DECISIONS.md` (newest first wins), then mazika's `docs/brief.md` §1 and §1a.
2. `aui-docs/REQUIREMENTS.md` and `aui-docs/HANDOFF.md`, where DECISIONS does not override them.
3. For the look and the behaviour of each part: mazika's `docs/ux-spec.md` §9 and `docs/research/ui-foundation-design.md`.

## How work arrives
aui is an ongoing thread. A project (mazika, la7za, …) asks for a part or a change; it is logged in `aui-docs/REQUESTS.md` with who asked, built here once, and released to every app. An app never forks a part: if it needs something different, the request comes here.

## Layers
- `tokens/` — the themes as data (Graphite, Sticker Deck). `scripts/gen-tokens.mjs` writes `dist/tokens.css` and `dist/tokens.json`. A theme never changes behaviour.
- `css/` — the parts, framework-free: each part is a documented DOM contract (`aui-docs/PARTS.md`) styled by classes, so a plain HTML app (la7za's web UI) and a React layer render the same DOM. `scripts/build-css.mjs` writes `dist/aui.css`, every rule inside `@layer aui`.
- `fonts/` — bundled OFL faces, never fetched from a network.
- `server/` — `audio-shelld` (Rust): the connected apps, the packages it installs and runs, the token, the shell's page. It touches no audio; that is audio-engine's.
- `shell/` — the shell's page, drawn with the kit. `sdk/` — the app contract (`sdk/CONTRACT.md`) and an app's side of it.
- `toolbox/` — makes an app from its page and one `audio-shell.json`: the package the shell runs, the standalone app, the VST3 and the AU, with JUCE. `toolbox/GUIDE.md` is the documentation, step by step, with what was found. Read its Findings before you change anything there.
- A React layer on top comes when an app asks for it (Q-08: framework-free first).

## Rules
- Never copy code, CSS or text from audio-ui or the fork, and never read the fork's history for it. Write from aui-docs and mazika's docs.
- No AudioUI, Cutoff or Tylium names, scope, CSS namespace or branding.
- Every tracked file has a row in `aui-docs/provenance.json`; every source file carries `SPDX-License-Identifier: MIT`.
- aui holds no app policy: no take, keep or star words. Apps pass their words in.
- The kit (`tokens/`, `css/`, `js/`) is presentation only: no audio, MIDI, storage or network. Those last two live in `server/` and `shell/`, and audio in neither.
- `toolbox/` holds nothing that belongs to one app: no ids, no sounds, no private details. JUCE is fetched, never copied in.
- The server refuses to answer off this computer and the tailnet without HTTPS, and every API route needs the token.
- Every colour in a part is a token; generated colours are uppercase `#RRGGBB`; no `light-dark()` or `color-mix()`.
- Focus is a 3px ring at a 2px offset, never removed. Targets are at least 24px. Every state has a shape or a word, never colour alone.
- Pin dependencies exactly and record each one's licence in `aui-docs/THIRD-PARTY.md`.
- Docs: short, plain sentences, a status line.

## Commands
```
node scripts/build.mjs        # dist/ and aui-docs/PARTS.md (--check: fail if out of date)
node --test                   # contrast, generated CSS, cascade layer, names, provenance, headers
cd server && cargo test && cargo clippy --all-targets -- -D warnings && cargo fmt --check
cargo run --manifest-path server/Cargo.toml    # the shell: open the link it prints
node server/e2e/shell.mjs     # the shell in a browser (after cargo build)
node toolbox/build.mjs toolbox/example --quick --check    # the example as a package, an app and plugins (needs CMake)
node scripts/bundle.mjs --audio-engine PATH --package FOLDER   # audio-shell in one folder: the shell, audio-engine, its packages
node scripts/shot.mjs         # gallery screenshots (Playwright, preinstalled Chromium)
```
Open `gallery/index.html` after a build to see every part in every theme.
Builds of each push run on the owner's Mac, never on GitHub's machines: `aui-docs/CI.md`.
