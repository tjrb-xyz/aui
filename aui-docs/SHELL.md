# audio-shell: the architecture

**Status:** proposed, 2026-12-29. Step 1 is built (`server/`, `shell/`, `sdk/`). The rest is a plan. The owner's words are in `DECISIONS.md`, 2026-12-29.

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
| **audio-engine** | the shared audio server | app policy |
| **dsper** | input and output setup, with its wizard, and speaker protection. It is an app in the shell | |
| **saqa** | carrying a mix or stems to other machines | |
| **mazika, la7za** | what makes each one itself | copies of the common parts |

**The shared audio server is audio-engine.** It already has devices, sessions, recordings, tokens and a handshake. A second one here would compete for the same devices. audio-shell connects to it over its API and links none of its code.

**Apps stay apart.** Each runs as its own process, at its own origin, under its own licence. One that stops takes nothing else down, and a page can't read another app's tokens.

## Rules

- The server answers on this computer, and on its Tailscale address when asked. It refuses any other address until it speaks HTTPS.
- Every API route needs the token. A `Host` it doesn't go by and another site's `Origin` are refused.
- An app's answer is untrusted: it is capped, checked, and its views must be at its own origin.
- Being reachable gives no right to listen. Hearing a mix, hearing stems and editing a session are to be separate grants.
- Every error reaches the person as a sentence.

## Steps

1. **Connect and show apps.** Built.
2. **The apps take the contract** (`sdk/CONTRACT.md`): mazika and dsper describe themselves; la7za also answers at the shared path.
3. **Setup moves to dsper:** one wizard for inputs and outputs, opened in the shell. mazika still plays and records without dsper.
4. **The common UI moves here,** one part at a time: the app switches to it, then deletes its own.
5. **The shell runs things:** it starts and stops audio-engine and the local apps, and one handshake signs them in.
6. **Remote:** HTTPS, an invitation for each person with its own grants, then a public address.
7. **Streams:** a session's mix or chosen stems, through saqa. A browser needs a path of its own, which saqa doesn't have yet.
8. **Shared sessions:** mazika's session protocol becomes the shell's. One host orders the edits.
9. **A versioned copy:** the ordered edits plus audio named by its hash, kept on a server the participants choose. Each machine fetches only what it lacks.

## Open

- **Two of the same app.** Today an app's id can be connected once. A la7za here and a hosted one need an id for each instance in the contract.
- **An app's own sign-in in a frame.** A remote app may ask for its token inside its view until step 5.
- **The name.** Classes and tokens stay `aui`: the kit keeps its name inside audio-shell, and no app has to change.
