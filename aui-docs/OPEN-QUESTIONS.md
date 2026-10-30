# aui — open questions for the owner

Every question still waiting on the owner, gathered in one place. They come from `IDEAS.md` (this branch) and from `REQUIREMENTS.md` §9 (branch `claude/happy-pasteur-7y8qeh`). Each one has the default that holds until the owner answers. Checked on 2026-10-30.

When the owner answers, the answer goes in `IDEAS.md` as a dated entry, verbatim, and its row leaves this file.

---

## Gates: no aui code lands before these

| Id | Question | Default until answered |
|---|---|---|
| Q-01 | Which licence does aui use? It must let GPL-3.0-only mazika use aui. It also decides whether MIT extensions and synthctrlr's plugins may bundle aui. | None. No component code lands. |
| Q-02 | Is the name "aui" too close to "AudioUI"? Which package name, npm scope and token prefix does aui publish under? | Keep "aui" as the repository's name. Publish nothing. |
| Q-03 | Keep the fork's history and its fork link, or start fresh? Make the repository private, or leave the fork network? The GitHub description still reads Tylium's "Dual-licensed GPL-3.0 / Commercial". Only the owner can change these three. | Keep the history for now. The owner changes the description. |
| Q-16 | bana's daemon on a public repository would run `claude/*` pushes on the owner's Mac. | No daemon. The owner runs `bana ci` by hand after reading the diff. |

synthctrlr waits on Q-01 and Q-02 too, since its plugins bundle aui.

---

## Ideas: nothing waits on these yet

### Packs and skins

1. **May a pack hold code,** such as custom React faces, or only data (a manifest, SVG and images, tokens)? Default: data only. It is safer and simpler to check. (IDEAS 2026-09-29, "Replica homages live in external, editable skin packs")
2. **How do people get packs:** by importing a file or folder, or from a pack browser inside the app? Default: import only (a choice). (same entry)
3. **The editor API.** The owner asked "should we have an editor api as part of aui". The proposal is yes, headless: a JSON Schema, `validate`, `load` and `apply`, `diff`, a contrast check and live reload, plus an inspect mode in React. A visual editor can come later on the same API. Default: build it as proposed. (IDEAS 2026-09-29, "Wrapper VST beside the pack…")

### Sound

4. **Two kinds of sound.** May a pack bring both an instrument plugin and a character filter right after a device, or only an instrument? Default: the format allows both; instruments come first (a choice). (IDEAS 2026-09-30, "The VSTs are instruments")
5. **Is a skin's character filter on or off** when someone picks the skin? No default yet. (IDEAS 2026-09-29, "A skin's sound as a filter on the output")

### Routing views

6. **Live signal on the back panels and the console view:** levels on cables, overload markers, latency per stage? No default yet. (IDEAS 2026-09-29, "Filter placement, a global bus and a bus view")
7. **What "session" means** in "add a shortcut in this session or all sessions": a DAW project, or one launch of the app? No default yet. (IDEAS 2026-09-29, "Answers: glass vs analog…")
8. **The tablet layout.** Is this reading right: on a tablet, the device list sits beside the buses and the patchbay? (IDEAS 2026-09-29, "Device list with compact views; tablet split layout")
9. **The compact device view.** What does it show: a few key controls, only meters and status, or whatever the device's author picks? And can you change things from it, or only look? (same entry)
10. **On a desktop,** are the list, the routing and the selected device all shown at once? (same entry)

### aui and the engine

11. **A view kit on the engine's TypeScript SDK.** The engine leaves this to aui (audio-engine@0d8e0cd:docs/DECISIONS.md §D-086 "Open:"). Default: yes, as a separate aui package, so aui's core never depends on the engine. (IDEAS 2026-09-30, "aui and the engine: separate, meeting inside an app")

---

## Moved elsewhere

- **Plugin formats, Pro Tools and Windows** went with the Jupiter-Xm work to synthctrlr. The project's rule already answers part of it: macOS first, and Linux only where it is cheap.
- **The first pack's name** belongs to synthctrlr's first pack, an unbranded homage of the Jupiter-Xm.
