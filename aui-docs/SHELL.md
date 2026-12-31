# audio-shell: the architecture

**Status:** ongoing, 2026-12-30. The window, the server, audio-engine's upkeep, the app contract, the toolbox, and installing and running packages are built (`server/`, `shell/`, `sdk/`, `toolbox/`). The rest is a plan. The owner's words are in `DECISIONS.md`, 2026-12-29.

aui grows from a UI kit into audio-shell: one window, and one server, for the family's audio apps.

## The parts

```
  browser, phone, tablet
        │  one page (shell/), drawn with the kit (tokens/, css/, js/)
        ▼
  audio-shelld (server/)          who may come in, which apps are connected, shared sessions
        │
        ├── apps, each its own server: mazika, la7za, dsper … on this computer or another one
        ├── audio-engine          all audio: devices, sessions, recordings
        └── saqa                  audio between machines
```

| Part | Holds | Never holds |
|---|---|---|
| **The kit** (`tokens/`, `css/`, `js/`, `i18n/`) | the look, the parts, the shared words | network, storage, audio, an app's rules |
| **The shell** (`shell/`, `server/`, `sdk/`) | the connected apps, sign-in, remote access, shared sessions | audio code, an app's data |
| **The toolbox** (`toolbox/`) | what makes an app of a web page: the package the shell runs, the standalone app, the VST3 and the AU | an app's own sound, ids or licences |
| **audio-engine** | the shared audio server | app policy |
| **dsper** | input and output setup, with its wizard; the control of sadaf; speaker protection. It is an app in the shell | |
| **sadaf** | audio-engine's driver, a daemon dsper controls. Optional: it adds DSP on every output, loopback, and several devices as one | |
| **saqa** | carrying a mix or stems to other machines | |
| **mazika, la7za** | what makes each one itself | copies of the common parts |

**The shared audio server is audio-engine.** It already has devices, sessions, recordings, tokens and a handshake. A second one here would compete for the same devices. It is part of audio-shell: the shell uses the one that already runs, or starts `audio-engined`, starts it again when it ends, and stops only one it started. It looks beside `audio-shelld`, then on the PATH, or takes `--engine PATH`. It stays a separate program: the shell links none of its code, and no sound passes through the shell.

**Everything else is a package.** audio-shell comes with a shelf, the `packages` folder beside `audio-shelld` (or `--packages DIR`), and installs from it on the "Add an app" page. Installing copies a package's folder to `~/.config/audio-shell/packages`.

| | What it is | After it is installed |
|---|---|---|
| **audio-engine** | part of audio-shell, beside `audio-shelld` | always there |
| **dsper** | a package, kind `app`, `with` sadaf | the shell runs it, and gives its page its token |
| **sadaf** | a package, kind `driver` | its files lie where audio-engine looks for them (`--driver-dir`). The sound setup puts the driver on the Mac when a person picks it |

- A package names the ones that are installed with it (`with`). One that this audio-shell doesn't carry, such as a Mac's driver on Linux, is said and holds up nothing.
- A request names a package by its id. It can't bring a program or a path, so whoever holds the token chooses only among what came with audio-shell.
- Another build on the shelf is offered as an update. Nothing is updated by itself.
- Removing dsper leaves sadaf, and removing sadaf's package leaves a driver that was set up. What an app kept stays.
- An engine that ran before audio-shell keeps the driver folder it was started with, and one built in its own checkout uses the driver built there.

`node scripts/bundle.mjs --audio-engine CHECKOUT --package FOLDER…` puts it all in one folder. Whether that folder may be given to others depends on audio-engine's and each package's licence, not on aui's.

**Apps stay apart.** Each runs as its own process, at its own origin, under its own licence. The shell runs the apps on this computer that are packaged for it (`~/.config/audio-shell/packages`, or inside an application), as it does audio-engine: it uses one that already answers, starts one otherwise, starts it again when it ends or was updated, and stops only what it started. An app can be sent away and taken back in the settings. One that stops takes nothing else down, and a page can't read another app's tokens.

## The window

- **The bar** works like a system's own. audio-shell stands at its start. The **daemons** stand at its end, then the Look menu and the settings. A daemon is an audio process in the background, such as audio-engine, or sadaf, which dsper controls. Its item shows its name, and a shape or a word when it is not simply running. Its menu holds its state, its small panel, and buttons that open its full views in the app bar.
- **The first run** connects dsper by itself when it answers at 127.0.0.1:8480 (`--dsper`), and asks how sound is used (below). Once there is a list of apps, it is the person's: a dsper that was removed stays away.
- **The sound setup** is the first thing a person at this computer sees. It asks whether to use the current audio device or dsper. The current device needs nothing more. With dsper, they pick sadaf or another device, loopback or physical. For sadaf, the shell asks audio-engine to install it: the person allows that on audio-engine's page, and the shell gives the right back when the install ends. Then dsper's own setup for the inputs and outputs opens. For another device that setup is skipped, and dsper opens where the device is picked. The choice is kept in `sound.json`. The settings show it, open what it set up, and start it again. API: `PUT /api/v1/sound`, `POST` and `DELETE /api/v1/sound/sadaf`, and `sound` in `GET /api/v1/apps`.
- **The app bar** holds the apps' views, with "+" after them. It stands at the left, the right or the bottom, whole or folded to its icons. The settings (the gear) set both, and the button at the bar's end folds it. Each device keeps its own. It starts at the left, and at the bottom of a window 760px wide or less. The view in front is lit. A view on this computer shows a computer. One on another server names it: `la7za on studio`. The name comes from the address: the first label of a Tailscale or `.local` name, otherwise the whole host. Folded, the computer or the server's name stands under the app's drawing. Moving the bar never loads an app again.
- **On another device,** the shell's own computer is a server like any other, so its views carry its name. An app that answers only at 127.0.0.1 can't open there, and the page says so.
- **The look** is one for everything: the kit's three skins, light or dark, temperature and contrast. It is set before the first paint and sent to every app. A computer starts in Graphite, a phone or a tablet in Sticker Deck, as in mazika.

## Rules

- The server answers on this computer, and on its Tailscale address when asked. It refuses any other address until it speaks HTTPS.
- Every API route needs the token. A `Host` it doesn't go by and another site's `Origin` are refused.
- An app's answer is untrusted: it is capped, checked, and its views must be at its own origin.
- Being reachable gives no right to listen. Hearing a mix, hearing stems and editing a session are to be separate grants.
- Every error reaches the person as a sentence.

## Tracks

audio-shell is an ecosystem, not one task. Each track moves on its own, and each piece is a pull request that works by itself.

| Track | Now | Next | Later |
|---|---|---|---|
| **Window** | app bar, "+", daemons, skins | two views side by side; "+" offers the apps it finds on this computer | an app to install, with its icon in the dock |
| **Apps** | la7za works as it is; dsper is an app that controls sadaf; one description makes a package, an app, a VST3 and an AU (`toolbox/GUIDE.md`) | mazika takes the contract and the toolbox; the Mac builds are tried in a DAW | one sign-in for every app |
| **Setup** | the shell asks how sound is used and installs sadaf; one wizard for inputs and outputs, in dsper, opened after that, from the settings and from sadaf's menu | mazika hands its own setup over. It still plays and records without dsper | |
| **Common UI** | the kit | mazika's and la7za's shared parts move here, one at a time: the app switches to the part, then deletes its own | |
| **Running things** | the shell starts audio-engine and the packaged apps, each its own process, and keeps them running | the sound setup and the packages are tried on a Mac | one download with everything in it |
| **Remote** | this computer, and its Tailscale address, for the shell and the apps it runs | HTTPS, and an invitation for each person with its own grants | a public address |
| **Streams** | | a browser's way to hear, which saqa doesn't have yet | a session's mix or chosen stems, through saqa |
| **Sharing** | | mazika's session protocol becomes the shell's; one host orders the edits | a versioned copy: the ordered edits plus audio named by its hash, on a server the participants choose |

What waits for what: Sharing waits for remote. Streams can start now.

## Open

- **An app's own sign-in in a frame.** A remote app may ask for its token inside its view until one sign-in exists (the Apps track). dsper asks for its link there.
- **The name.** Classes and tokens stay `aui`: the kit keeps its name inside audio-shell, and no app has to change.
