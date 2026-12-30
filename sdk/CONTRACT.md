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

Send `Content-Security-Policy: frame-ancestors 'self' <origins>` with the shell's address among the origins, such as `http://127.0.0.1:8475`. A person adds it once, in the app's own settings. Without it the browser leaves the window empty.

## 3. Talk to the shell

`sdk/js/audio-shell.mjs` does this part. The messages are plain objects sent with `postMessage`, each only to the other's origin.

| From | Message | Meaning |
|---|---|---|
| app | `{type: "app.ready", app, contract: 1, view}` | The view is up. Without it, audio-shell says after 6 s that the app may not allow it. |
| shell | `{type: "ui.tokens", theme, mode, tint, contrast}` | The look, after `app.ready` and on each change. aui's `applyHostTokens` takes it. |

The frame is sandboxed: scripts, forms, pop-ups and downloads work, and moving the shell's own window does not. Only an app on this computer may ask for the microphone and MIDI, and the browser still asks the person.
