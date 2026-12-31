# The audio-shell app contract

**Status:** contract 1, first draft, 2026-12-29. It is la7za's contract with a host, made general, so la7za works in audio-shell as it is.

An app is any server that says what it is and shows its own pages. It keeps its own code, data, licence and sign-in. audio-shell shows its views and gives them the look.

## 1. Say what you are

Answer `GET /.well-known/audio-shell-app` with JSON, without a token:

```json
{
  "contract": 1,
  "id": "xyz.tjrb.example",
  "name": "Example",
  "version": "0.1.0",
  "summary": "One sentence for the list of apps.",
  "kind": "app",
  "provides": ["library"],
  "views": [
    { "id": "main", "name": "Example", "url": "/?embed=1" },
    { "id": "panel", "name": "Example", "url": "/?view=panel&embed=1", "width": 340 }
  ],
  "daemons": [
    { "id": "driver", "name": "Driver", "provides": ["io"], "views": ["panel"],
      "status": { "state": "ok", "text": "Running." } }
  ],
  "setup": { "needed": false, "view": "main" }
}
```

- `id`: letters, digits, dots, dashes and underscores. It names the app for good. The same app on two servers has one id and two entries.
- `url`: a path on the app's own address. A view at any other origin is refused.
- `width`: the view is narrow. The first one a daemon has is its panel, in its menu. An app's is made to stand beside another app's view, and has no place yet.
- `kind`: `app` (the default) or `daemon`. An app's views stand in the app bar. A daemon is an audio process in the background: it stands in the top bar, and its full views open from its menu, in the app bar until they are closed.
- `daemons`: the daemons this app controls, at most 8, as dsper controls sadaf. Each has an `id`, and can have a `name`, `summary`, `status`, `provides` and `views`: ids of the app's own views, for its panel and its menu.
- `setup`: the view that sets the app up. It is not in the app bar until it is opened. While `needed` is true, audio-shell opens it once by itself when nothing else is in front. The app that provides `io` on this computer (dsper) is different: its setup opens only when the person chose sadaf in audio-shell's sound setup. Its `setup` can also name `devices`, the view where a device is picked without that setup.
- `status`, for an app or a daemon: `{"state": "ok" | "warning" | "off", "text": "One sentence."}`. audio-shell asks about every 10 s while its page is in view.
- `provides`: what other apps may use it for: `library`, `io` (inputs and outputs), `engine`, `stream`, `session`. An app's drawing in the app bar, and a daemon's in the top bar, come from it.
- Put nothing private in the answer. Anyone who reaches the address can read it.
- The answer is at most 256 KB and is not a redirect.

audio-shell looks after audio-engine itself, so nobody connects it by hand. It also asks `/.well-known/la7za` and `/.well-known/audio-engine`, the paths those two had first.

## 2. Let the shell show you

Send `Content-Security-Policy: frame-ancestors 'self' <origins>` with the shell's address among the origins, such as `http://127.0.0.1:8475`. Without it the browser leaves the window empty.

When audio-shell starts the app itself, it puts its own addresses in the environment, as `AUDIO_SHELL_ORIGINS`, with spaces between them. Take each that is a plain `scheme://host:port`. An app that audio-shell didn't start allows `http://127.0.0.1:8475`, and a person adds any other address once, in the app's own settings.

### Packages

The page's own calls, for a wizard that needs an app that isn't there yet. All need audio-shell's token.

| Call | Answer |
|---|---|
| `GET /api/v1/apps` | also has `packages: [{id, name, summary, version, kind, with, missing, state, carried, update, problem}]`. `kind` is `app` or `driver`. `state` is `offered`, `installing`, `installed` or `failed` (then `problem` is a sentence). `missing` are those of `with` this audio-shell doesn't carry |
| `POST /api/v1/packages/{id}` | `202 {installing: [ids]}`: the package and the ones in its `with`. The list says how it goes. `404`: not carried here. `409`: another install is going |
| `DELETE /api/v1/packages/{id}` | `204`. What the app kept stays |

An app that was installed is started within about two seconds, and then stands in `apps`.

## 3. Talk to the shell

`sdk/js/audio-shell.mjs` does this part. The messages are plain objects sent with `postMessage`, each only to the other's origin.

| From | Message | Meaning |
|---|---|---|
| app | `{type: "app.ready", app, contract: 1, view}` | The view is up. Without it, audio-shell says after 6 s that the app may not allow it. |
| shell | `{type: "ui.tokens", theme, mode, tint, contrast}` | The look, after `app.ready` and on each change. aui's `applyHostTokens` takes it. |
| shell | `{type: "app.token", token}` | The token the app's server keeps for its own page (`server.token_file` in audio-shell.json), after `app.ready`. Only for an app audio-shell runs, and only when the person is on the same computer. Anywhere else, the app's own way in decides. |

The frame is sandboxed: scripts, forms, pop-ups and downloads work, and moving the shell's own window does not. Only an app on this computer may ask for the microphone and MIDI, and the browser still asks the person.

## 4. In a window or a plugin of your own

aui's toolbox makes a standalone app, a VST3 and an AU from the same page (`toolbox/GUIDE.md`). There the page is not in a frame. It has `window.audioShell` before its own scripts run, and in a browser or audio-shell it hasn't:

| `window.audioShell` | |
|---|---|
| `contract` | `1` |
| `kind` | `"app"` or `"plugin"` |
| `sound` | true when the app's own sound is in the window too, and answers `app.sound` |
| `token` | the token the app's server keeps for its own page, or null |
| `send(message)` | says something to the window |
| `listen(hear)` | calls `hear(message)` for each message, and at once with the last of each `host.` kind. Returns a function that ends it |

`connectShell` in `sdk/js/audio-shell.mjs` uses it by itself.

| From | Message | Meaning |
|---|---|---|
| page | `{type: "app.ready", app, contract: 1, view}` | The page is up. Nothing is said to it before. |
| window | `{type: "host.context", app, track, bpm, beatsPerBar, playing, beat}` | What the DAW has: its name, the track's name, the tempo and the place. What it doesn't say is left out. It comes when something changes, at most a few times a second. |
| both | `{type: "app.sound", body}` | Between the page and the app's own sound. `body` is the app's to choose. |
| page | `{type: "page.open", url}` | Opens an address in the person's browser. Links to other sites do this by themselves. |
| page | `{type: "page.save", name, data}` | Asks where to keep a file, given as base64. Links with `download` do this by themselves. |
| page | `{type: "page.problem", text}` | Shows a sentence in a box of the system's own, for what the page can't show itself. |
| page | `{type: "server.choose"}` | Shows where a person can pick another server for this window. |

Ignore a message you don't know: more will come.
