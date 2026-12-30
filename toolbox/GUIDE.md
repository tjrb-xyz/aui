# The toolbox: from a web app to audio-shell, an app, a VST3 and an AU

**Status:** first version, 2026-12-29. On Linux, the example (`toolbox/example/`), la7za and mazika were made and opened: the package, the app and the VST3, with their windows. On a Mac, the app, the VST3 and the AU are made, signed ad hoc, and both plugins load and keep their state in the check host. Nobody has looked at a window on a Mac yet. "Not tried" at the end lists what is open.

An audio-shell app is a server with a web page (`sdk/CONTRACT.md`). The toolbox takes such an app, and one file that describes it, and makes:

| Format | What it is | Who runs the server |
|---|---|---|
| `shell` | A folder audio-shell runs. **This is the base build**: the others are made around it. | audio-shell, as a process of its own |
| `app` | A program with a window that shows the page. It carries the `shell` folder inside. | the app |
| `vst3`, `au` | The same page in a DAW, on a track. Made with JUCE. | the plugin, from the installed app or package |

The page is the same everywhere, so an app is updated by updating its server. The plugin itself changes only when its own sound does.

- [Quick start](#quick-start)
- [Bring an app, step by step](#bring-an-app-step-by-step)
- [Every field of audio-shell.json](#every-field-of-audio-shelljson)
- [How it runs](#how-it-runs)
- [Changing the toolbox](#changing-the-toolbox)
- [Findings](#findings)
- [Not tried](#not-tried)

## Quick start

You need Node 22, CMake 3.22 and a C++ compiler (Xcode's tools on a Mac). On Linux also `libwebkit2gtk-4.1-dev libasound2-dev libcurl4-openssl-dev libfreetype-dev libfontconfig1-dev libxrandr-dev libxinerama-dev libxcursor-dev libxcomposite-dev`. The first build fetches JUCE 9.0.6.

```sh
node toolbox/build.mjs toolbox/example --check
```

It ends with a list of what it made, in `toolbox/example/build/audio-shell/`. `--check` also opens each plugin in a small host, plays a note, and saves and restores its state.

| Option | What it does |
|---|---|
| `--formats shell,app` | Only these. Without it, all that this system can make. An AU needs a Mac. |
| `--check` | Opens the VST3 and the AU as a DAW does. It fails if one doesn't open or its state changes. |
| `--install` | Puts the results where audio-shell and DAWs look: `~/.config/audio-shell/packages`, `~/Applications`, `~/Library/Audio/Plug-Ins` (Linux: `~/.vst3`). |
| `--quick` | Leaves out link-time optimisation. Use it while you work; a build you give away leaves it off. |
| `--no-server-build` | Skips the app's own `server.build`, when the server is built already. |
| `--juce DIR` | A JUCE 9.0.6 you have, in place of fetching it. |
| `--sign IDENTITY` | Signs with an Apple identity. Without it a Mac build runs only on the Mac that made it. |
| `--out DIR` | Another folder for the results. |

## Bring an app, step by step

Do these in order. Each step can be tried before the next. The commands stand in the app's repository, with aui beside it.

### 1. The server says what it is

Answer `GET /.well-known/audio-shell-app` (`sdk/CONTRACT.md` §1). The first view with no `width` should be the whole app, with its own navigation.

*Try it:* `curl http://127.0.0.1:PORT/.well-known/audio-shell-app`

### 2. The server lets audio-shell frame it

audio-shell starts the server with its own addresses in `AUDIO_SHELL_ORIGINS`, separated by spaces. Put them in `Content-Security-Policy: frame-ancestors 'self' …`. When the variable isn't there, use `http://127.0.0.1:8475`. Check that each is a plain `scheme://host:port` first. Being allowed to frame the page is all they get: don't add them to CORS.

*Try it:* start audio-shell (`cargo run --manifest-path server/Cargo.toml`), press "+", and give it the app's address.

### 3. The page says it is ready, and hears the window

Use `sdk/js/audio-shell.mjs`, or do the same by hand:

- `connectShell({app, view, onTokens, onMessage})` sends `app.ready` and hears the rest. It works in audio-shell's frame and in a window the toolbox made. In a browser it returns null.
- In a window or a plugin there is `window.audioShell` (`sdk/CONTRACT.md` §4). If the server asks its own page for a token, take `audioShell.token`. In audio-shell the same token comes as `{type: "app.token", token}`, right after `app.ready`. Both need `server.token_file` (step 5).

### 4. The page does without what a plugin's window doesn't have

- **Replace `alert()`, `confirm()` and `prompt()`** with a `<dialog>`. On a Mac they show nothing in here: `confirm()` answers "no" and `prompt()` answers null at once.
- Downloads work as links with `download`, also from `blob:` and `data:`, up to 256 MB. The window asks where to put the file.
- Links to other sites and `window.open` go to the person's browser. `window.open` returns nothing here, so a page that opens an empty tab and fills it later sends `{type: "page.open", url}` in its place.

*Try it:* search the app's scripts for the three words. A test that keeps them out is worth having.

### 5. Write audio-shell.json

Start from `toolbox/example/audio-shell.json`. The table below has every field. Pick `kind`:

- `instrument` when it plays from MIDI,
- `effect` when it sits on a track that has sound. The sound passes through unchanged, and the page's own sound is added.

`maker_code`, `code` and `bundle_id` name the plugin in every project that uses it. **Never change them after the first release**: a DAW would no longer find the plugin. If the app has a plugin already and this one replaces it, give it that one's codes (see Findings, "Taking over from an older plugin").

*Try it:* `node ../aui/toolbox/build.mjs . --formats shell`. It names each field that is wrong, in a sentence.

### 6. Run the package in audio-shell

Add `--install`, or copy the folder to `~/.config/audio-shell/packages/<id>`. audio-shell finds it within a few seconds, starts it, and shows it in the app bar.

### 7. Make the app and the plugin

```sh
node ../aui/toolbox/build.mjs . --quick --check
```

Open the app first: it is the quickest way to see the page in a native window. Then look at the plugin without a DAW:

```sh
CHECK=build/audio-shell/work/juce/audio_shell_check_artefacts/Release/audio-shell-check
$CHECK build/audio-shell/NAME.vst3 --window=60 --wav=/tmp/heard.wav
```

It keeps the window open for 60 seconds with a note each second (for an effect, also a sine at a quarter of full scale on the track), and writes what a track would have recorded. `--state=FILE` and `--save=FILE` load and keep a project's state. Give the options with `=`.

### 8. Only if it must play in time: the app's own sound

The page's sound reaches the track about 0.1 s late, and not at all while the window is closed. That is fine to listen to a sample, and wrong for a drum pad. What must keep time is C++, in `plugin.sound`:

1. A `.cmake` file that adds sources to `audio_shell_app` (`toolbox/example/sound/beep.cmake`).
2. A class that implements `audio_shell::Sound` (`toolbox/juce/src/Sound.h`), and the two functions `makeSound` and `addParameters`.

The page and the sound talk with `{type: "app.sound", body}`, both ways. Keep the sound small: what it draws, finds and decides belongs in the page and the server, which are easy to update. A project keeps what `save()` returns. Save names and ids there, not audio.

### 9. Write down what is the app's own

This repository is public. What is private to an app (its licences, ids, release steps, plans) goes in a document in the app's own repository, with a link to this guide.

## Every field of audio-shell.json

`toolbox/manifest.mjs` checks them, and is the last word. Names and sentences are plain ASCII, because they go into tables that DAWs read in many ways.

| Field | What it is |
|---|---|
| `audio_shell` | `1`, the version of this file's format |
| `id` | The app's id, the same one its server says |
| `name`, `maker`, `summary` | As people and DAWs see them |
| `website` | Optional, `https://` |
| `icon` | A square `.png` in the app's folder, 512 px or more. The app and the plugins need it, the package doesn't |
| `kind` | Leave it out for an app. `driver` is audio-engine's driver as a package: files only, no `server`, `window` or `plugin` |
| `with` | Optional: ids of packages that audio-shell installs together with this one |
| `driver.build`, `driver.files` | For a `driver`: commands that build it, and the files audio-engine looks for, as `{"NAME": "path"}` |
| `version` | Three numbers, or `{"file": "Cargo.toml"}` / `{"file": "package.json"}` so it stands in one place |
| `server.build` | Commands that build the server, each a list of words. They run in the app's folder, without a shell |
| `server.program` | Where the program is after that. It has to start by itself, with nothing beside it that isn't in `server.files` |
| `server.files` | What it needs beside the program: `{"ui": "dist"}` puts `dist` at `{files}/ui`. Another program goes the same way ("An app that needs another program", below) |
| `server.run` | The words that start it. `{port}` is its port and `{files}` its files. **It must listen on `127.0.0.1` alone** |
| `server.share` | Words added when it is shared: `{address}` is each address to answer at too |
| `server.port` | Its usual port. Each app has its own |
| `server.token_file` | Optional: where it keeps the token its own page needs, from `{data}` or `{config}`, or from `{home}` for a program that uses the same place on every system |
| `window` | `path` on the server, and the `width` and `height` it opens with |
| `plugin` | Leave it out and there is no VST3 or AU |
| `plugin.kind` | `instrument` or `effect` |
| `plugin.maker_code`, `plugin.code` | Four letters or digits, one a capital. The maker's is the same for all of their plugins |
| `plugin.bundle_id` | A reverse domain name |
| `plugin.categories` | VST3 categories, such as `["Instrument", "Sampler"]` |
| `plugin.sound` | Optional: the `.cmake` of the app's own sound |

## How it runs

**One server for each app.** audio-shell, the app's window and every plugin of it share one process. Each looks first whether the app answers at its port, and checks its id. If nothing does, it starts the server itself, a plugin only while its window is open. **Who started it stops it.** When that one closes, another that still needs the server starts it again, within a few seconds.

**Where the server comes from.** A plugin carries no server: twenty plugins on twenty tracks would mean twenty copies to update. It uses the first of these that it finds:

1. the package inside the app it is part of,
2. `/Applications/NAME.app`, then `~/Applications/NAME.app`,
3. `~/.config/audio-shell/packages/ID`.

When there is none, the window says so and offers to use a server on another computer. "Use another server…" in the app's Window menu opens the same page later, and so does the page, with `{type: "server.choose"}`.

**Sharing.** An app answers only on this computer. When audio-shell is started with `--listen`, it gives the apps that have `server.share` its Tailscale address as well, and the app's own token rules decide who gets in. audio-shell never opens an app to any other network. Being reachable gives no right to listen: hearing a mix, hearing stems and editing are to be separate grants (`aui-docs/SHELL.md`).

**The shelf.** A package in the `packages` folder beside `audio-shelld` is offered on the "Add an app" page, with an Install button. `scripts/bundle.mjs` puts them there. The toolbox writes a `build` into each package, made from its files, so audio-shell sees that another build came and offers an update.

**Updating.** Replace the package's folder in one move (`--install` does). audio-shell sees that the program changed and starts the new one. A window loads the page again when the server is back.

**The page's own sound** in a plugin goes to the track: Web Audio, `<audio>` and `<video>`. In the app it plays as in a browser. Frames of other sites (a video service's player) can't be reached, and play on the computer's own output.

## Changing the toolbox

| To change | Look in |
|---|---|
| a field of the description | `manifest.mjs`, then `describe()` in `build.mjs`, then `juce/CMakeLists.txt` |
| what the page can ask of the window | `juce/page/bridge.js` (its side), `juce/src/Editor.cpp` `hear()` (the window's), `sdk/CONTRACT.md` §4 |
| how the page's sound reaches the track | `capture()` in `bridge.js`, `juce/src/PageSound.cpp` |
| finding, starting and stopping the server | `juce/src/Server.cpp` for windows and plugins, `server/src/run.rs` for audio-shell. **Change both** |
| installing, updating and removing a package | `server/src/packages.rs` |
| what an app's sound can do | `juce/src/Sound.h`, `Processor.cpp` |
| the app's window and its menu | `juce/src/App.cpp` |
| the page shown without a server | `juce/page/waiting.html` |
| what counts as a working plugin | `juce/check/Check.cpp` |
| how the results are signed and put together | `build.mjs` |

Then run `node --test`, build the example with `--check`, and open its window. The example uses every part, so extend it when you add one.

If an app needs something only it would use, it belongs in the app: in its page, or in its `plugin.sound`. If two would use it, it belongs here. Ask in `aui-docs/REQUESTS.md`.

## Findings

What was learnt on the way, with the reason, so nobody has to find it again.

### The choice of tools

- **JUCE 9.0.6**, by the owner's decision. It is fetched at build time and never copied into this repository. It is AGPLv3 or commercial: **whoever gives away a build needs one of the two**, and this repository's MIT licence doesn't change that.
- **A plugin written in Rust** was looked at first: `nice-plug`, the successor of nih-plug, with `clap-wrapper` for VST3 and AU. It is possible. JUCE won because one codebase makes the VST3, the AU and the app, and its web view and its window handling are already tried in many DAWs.
- **The page over HTTP, not files packed into the plugin.** JUCE can serve a page from inside the plugin. Then every update of the page would be a new plugin, which is what this is meant to avoid.
- **JUCE's own standalone window** was replaced (`App.cpp`). It has an "Options" button that means little to people, and it opens the microphone for an effect.

### The web view

- **On a Mac, `confirm()`, `prompt()` and `alert()` do nothing**, and no error says so. The page just seems not to react.
- **Downloads do nothing there either.** The bridge reads the file in the page and sends it to the window. It keeps each `Blob` when its address is made, because a page's own policy (`connect-src 'self'`) stops it from fetching `blob:` addresses, and because pages let go of the address right after the click.
- **A link a script makes and clicks** without putting it in the page is heard by no listener. So the bridge also stands in front of `HTMLAnchorElement.click`.
- **The injected script runs in the main frame only, but the door to the native side is open to every frame.** A frame from another site could talk to the plugin. Every message carries a key, made for each window and kept inside the script.
- **`pageAboutToLoad` is asked for frames too**, with nothing but an address. So it can't be used to keep the window on the app's own page, and links to elsewhere are caught in the page.
- **The microphone** is the DAW's to allow, not the plugin's: macOS asks once, in the DAW's name.
- **Say `127.0.0.1`, never `localhost`.** On a Mac, App Transport Security decides which plain `http://` addresses a web view opens, and it goes by the program's `Info.plist`: the DAW's, not the plugin's. The app's own allows them (`PLIST_TO_MERGE` in `juce/CMakeLists.txt`). For a program that doesn't, [a report from macOS 26.5](https://forums.creativeclouddeveloper.com/t/allow-http-localhost-on-macos-tahoe/12365) says `http://localhost` is refused and `http://127.0.0.1` still opens. The toolbox uses the second. We haven't seen either in a DAW ourselves.
- **So a plugin that shows the app of another computer needs that one's `https://` address**, for a DAW that refuses plain ones. In the app, a plain address works.
- Copy and paste work with the usual keys on a Mac. JUCE does that part.

### The page's sound on the track

- **An audio worklet needs a module from an address that the page's policy allows**, and an app's policy often doesn't. A `ScriptProcessorNode` needs none. It is old and marked as deprecated, and works in every web view today.
- `<audio>` has to be led into Web Audio by hand. A file from another origin goes silent in there, so those are left alone.
- The sound travels as text through JUCE's message channel, 2048 frames at a time. That costs little and arrives about 0.1 s late. Silence isn't sent.

### Processes

- **A package is swapped in whole**: copied beside its place, then renamed. Copied file by file, audio-shell would find a program that is only half there.
- **A package's folder is named by its id.** audio-shell passes over one that isn't.
- **A server gets no terminal.** What it says when it fails is what helps, so its last line is shown in the window or in audio-shell's list. A window keeps the whole log: `~/Library/Logs/audio-shell/ID.log` on a Mac, `~/.local/state/audio-shell/ID.log` on Linux.
- **A DAW scans plugins** by making one and dropping it at once. So a plugin starts a server only when its window opens. Until then the app's own sound works with what it kept on this computer.

### Building

- Link-time optimisation takes most of the time of a build. `--quick` leaves it out, and `ccache` helps with the rest (`CMAKE_CXX_COMPILER_LAUNCHER=ccache`).
- JUCE puts names into C++ text. Quotes, `$` or letters outside ASCII break that in ways that are hard to read, so the description refuses them with a sentence.
- **CMake drops a definition that has a `#` in it**, with a warning nobody sees, and the compiler then misses the name. A page whose address is `/#/recorder` found that. The window's path is in a header of its own now (`WindowPath.h`).
- **A program that opens AUs needs `CoreAudioKit`** on a Mac. JUCE links it into plugins, and not into the programs that host them. The check host asks for it itself.
- **macOS only knows installed AUs.** Opening one from a build folder fails, though its file is read. The check host registers it for itself first (`AudioComponentRegister`), so nothing has to be installed to test it. It says version 0.0.1 for every AU, because that is the version it registers it with. The AU's own is in its `Info.plist`.
- `setResizeLimits` resizes the window at once, and that overwrote the size a project had saved. The editor reads the saved size first.

### Bringing a second app

la7za was the first app, and the toolbox was shaped on it. mazika, the second, needed four things more:

- **A server that depends on another program has to start without it.** audio-shell, an app or a plugin starts it at any moment, and a server that exits looks broken. Let it serve its page, say what it waits for, and go on by itself. The page should ask again by itself too.
- **A token for the page in audio-shell**, not only in a window: `app.token` came from this.
- **A page that opens an empty tab at the press and fills it later** needs `page.open` in a window, since `window.open` returns nothing there.
- **A path with a `#`**, above.

What the app had to change was small: one route, one header, one way to start, and one file for its page.

### An app that needs another program

mazika needs audio-engine to run. In audio-shell somebody looks after that one already. In mazika's own window nobody did, so its server does now:

- **Carry it in `server.files`**, and give the server its path in `server.run`: `"--engine", "{files}/audio-engined"`. Every program in there is signed with the app.
- **Ask first.** The other program may run already, started by a person or by audio-shell. Use that one, and never stop it. Stop only the one you started.
- **Start it after the server has its own port.** A second copy of the server gets none, ends, and must not have started anything.
- **`AUDIO_SHELL_ORIGINS` says that audio-shell started the server.** Leave a shared program to audio-shell then: two that look after it start it twice.
- **One that doesn't answer may be saving.** Started again in that moment, there are two on the same files, and the first one deletes the address the second wrote. See whether its process is still there before you start another.
- **Give it time to end.** A window waits 5 s for the server and then ends it by force. Ask the other program to stop at once, so that it finishes by itself even then.
- On a Mac the microphone is asked for in the name of the app whose window it is, also for a program that its server started. Not tried yet.

### Taking over from an older plugin

A plugin with the same `maker_code`, `code` and `bundle_id` opens in the projects of the older one. Then:

- keep the ids of the parameters,
- read the older state in `Sound::restore`. The toolbox passes a state it doesn't know to it, whole, and takes the parameters from a part called `parameters`,
- save a state with the old plugin before you delete it, and open it with `audio-shell-check --state=FILE`.

### Trying windows without a screen

`Xvfb` and `xdotool` are enough on Linux, with a small window manager such as `openbox`: without one, WebKitGTK never gets the keyboard. Set `XDG_CONFIG_HOME` to an empty folder, so the try doesn't touch your own settings.

## Not tried

- **A window on a Mac**: the page inside the app, the VST3 and the AU. First look whether a DAW's web view opens `http://127.0.0.1` ("The web view", above). A window that stays empty while the same page works in the app means that it doesn't. The way out is then JUCE's own page provider, passing requests on to the server.
- **Any real DAW.** Only the check host.
- **Dragging a file from the page onto a track** on a Mac, with `Host::drag`.
- **Windows.** Parts of it are written, none is built.
- **Giving builds to other people**: an Apple identity, notarisation and an installer are each app's own.
