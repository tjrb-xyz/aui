# aui

The shared UI kit of the mazika apps: theme tokens, a framework-free set of parts, and the fonts they use. mazika, la7za and the other apps draw with it, so they look and behave as one family, on their own and inside mazika.

**Status:** early. Three skins (Graphite, the default; Sticker Deck; Pip, Sticker Deck with a Lilac accent), sixteen parts, a host-theme helper, a few controls that need a script, and a gallery. A React layer comes when an app asks for it. Requests from the projects: `aui-docs/REQUESTS.md`.

```
node scripts/build.mjs   # dist/
node --test              # checks
node scripts/shot.mjs    # gallery screenshots in .shots/
```

- `dist/tokens.css`: every theme as CSS custom properties (`--aui-*`), switched by attributes on `<html>`.
- `dist/aui.css`: the parts, inside `@layer aui`. Their DOM contracts are in `aui-docs/PARTS.md`.
- `dist/fonts.css` and `dist/fonts/`: the bundled faces (OFL-1.1).
- `dist/appearance.js` (plain script) and `appearance.mjs` (module): settings on `<html>`, kept per device, and a host's theme (`ui.tokens`) applied safely.
- `dist/controls.js` (plain script, after `appearance.js`) and `controls.mjs`: a knob (drag, keys, double-click), a waveform drawn in the skin's face, and the Look menu (skin, colour mode, temperature, contrast).
- `gallery/index.html`: every part in every theme.

aui is fresh code under the MIT licence. It is inspired by [audio-ui](https://github.com/cutoff/audio-ui), and none of its code or text is used.
