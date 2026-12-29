# aui

<a href="https://tjrb.xyz"><img src="brand/tjrb-xyz.svg" alt="" height="18"> tjrb.xyz</a>

The shared UI kit of the mazika apps: theme tokens, a framework-free set of parts, and the fonts they use. mazika, la7za and the other apps draw with it, so they look and behave as one family, on their own and inside mazika.

**aui is becoming audio-shell:** the same kit, plus a shell that connects the audio apps on this computer and on others and shows them in one window. [`aui-docs/SHELL.md`](aui-docs/SHELL.md) has the plan, and [`sdk/CONTRACT.md`](sdk/CONTRACT.md) says how an app joins. What runs today:

```
cargo run --manifest-path server/Cargo.toml -- --engine PATH/TO/audio-engined   # open the link it prints
```

Add `-- --listen 100.x.y.z` (this machine's Tailscale address) to open it from your other devices. An app must allow the shell's address to show it; in la7za that is `host_origins` in `config.toml`, in dsper `--allow-origin`.

**Make an app of a web page:** the toolbox takes a server with a page and one description, `audio-shell.json`, and makes the package audio-shell runs, a standalone app, a VST3 and an AU. [`toolbox/GUIDE.md`](toolbox/GUIDE.md) goes through it step by step, with what was found on the way.

```
node toolbox/build.mjs toolbox/example --check
```

**Status:** early. Three skins (Graphite, the default; Sticker Deck; Pip, Sticker Deck with a Lilac accent), seventeen parts that mirror on a right-to-left page, a host-theme helper, a few controls that need a script, catalogs of words in English and Arabic (a draft), and a gallery. A React layer comes when an app asks for it. Requests from the projects: `aui-docs/REQUESTS.md`.

```
node scripts/build.mjs   # dist/
node --test              # checks
node scripts/shot.mjs    # gallery screenshots in .shots/
```

- `dist/tokens.css`: every theme as CSS custom properties (`--aui-*`), switched by attributes on `<html>`.
- `dist/aui.css`: the parts, inside `@layer aui`. Their DOM contracts are in `aui-docs/PARTS.md`.
- `dist/icons.css`: the drawings of the icon part (Phosphor Icons, MIT), and `dist/icons.json`: their names.
- `dist/fonts.css` and `dist/fonts/`: the bundled faces (OFL-1.1), with Noto Sans Arabic for the Arabic range in every family.
- `dist/appearance.js` (plain script) and `appearance.mjs` (module): settings on `<html>`, kept per device, and a host's theme (`ui.tokens`) applied safely.
- `dist/i18n/<locale>/*.ftl`: the words, as Fluent catalogs: aui's own (`aui.ftl`) and the sound vocabulary the apps share (`sound.ftl`). Servers and command lines read the same files. Guide: `aui-docs/I18N.md`.
- `dist/fluent-bundle.js` (Fluent's bundle, Apache-2.0) and `dist/i18n.js` / `i18n.mjs`: a localizer over the catalogs (`createL10n`), language negotiation and direction.
- `dist/controls.js` (plain script, after `appearance.js` and `i18n.js`) and `controls.mjs`: a knob (drag, keys, double-click), a waveform drawn in the skin's face, and the Look menu (skin, colour mode, temperature, contrast), in the page's language.
- `dist/tjrb-xyz.svg`: the tjrb.xyz mark, for where the `brand` part can't go (a README, a plugin's window). tjrb.xyz is an alias, not a company, so the name stands alone.
- `gallery/index.html`: every part in every theme.

aui is fresh code under the MIT licence. It is inspired by [audio-ui](https://github.com/cutoff/audio-ui), and none of its code or text is used.
