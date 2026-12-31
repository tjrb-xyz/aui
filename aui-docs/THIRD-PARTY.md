# aui: third-party material

**Status:** one runtime dependency, Fluent's bundle (for the catalogs in `i18n/`), five fonts and an icon set, all unmodified, each with its licence text. The build and tests use only Node's own modules; the browser test and the screenshot script use the Playwright that is already on the machine and ship nothing. The build workflow installs its own: `playwright` 1.63.0 from npm (Apache-2.0) with its Chromium, in the build's container only (`CI.md`).

| Material | Version | Licence | Files | Source |
|---|---|---|---|---|
| Inter (variable, weight axis), latin and latin-ext subsets | `@fontsource-variable/inter` 5.3.0 | OFL-1.1 | `fonts/inter/*.woff2`, `fonts/inter/OFL.txt` | npm, `npm pack` |
| Fredoka (variable, weight axis), latin and latin-ext | `@fontsource-variable/fredoka` 5.3.0 | OFL-1.1 | `fonts/fredoka/` | npm |
| Atkinson Hyperlegible Next (variable), latin and latin-ext | `@fontsource-variable/atkinson-hyperlegible-next` 5.3.0 | OFL-1.1 | `fonts/atkinson-hyperlegible-next/` | npm |
| Atkinson Hyperlegible Mono (variable), latin and latin-ext | `@fontsource-variable/atkinson-hyperlegible-mono` 5.3.0 | OFL-1.1 | `fonts/atkinson-hyperlegible-mono/` | npm |
| Noto Sans Arabic (variable, weight axis), arabic subset: answers for the Arabic range inside every family | `@fontsource-variable/noto-sans-arabic` 5.3.1 | OFL-1.1 | `fonts/noto-sans-arabic/` | npm, `npm pack` |
| Fluent's bundle, the UMD build (defines `globalThis.FluentBundle`) | `@fluent/bundle` 0.19.1 (Mozilla) | Apache-2.0 | `vendor/fluent-bundle-0.19.1.js`, `vendor/fluent-bundle-LICENSE.txt`; shipped as `dist/fluent-bundle.js` | npm, `npm pack` |
| Phosphor Icons, the bold and fill drawings of the 60 icons named in `scripts/take-icons.mjs` | `@phosphor-icons/core` 2.1.1 | MIT | `icons/phosphor.json`, `icons/phosphor-LICENSE.txt`; shipped as `dist/icons.css` | npm, `npm pack` |

`fonts/unicode-ranges.json` holds the latin, latin-ext and arabic ranges from the same packages' `unicode.json`.

SHA-256 of Fluent's bundle, the icons and the Arabic face:

```text
08fc26d9b0d7e43c8c96eeb4757a94cc48ce2b4c36b5547ebc415dc7dc94f39c  vendor/fluent-bundle-0.19.1.js
cef0d28a4c157a7b24e784fab9e292a4054551386e54952a7c13f73c0c0d1216  icons/phosphor.json
ce85091f020920b65762b387b194ef59457ea5b25b760f2dcc35240a94bb8669  fonts/noto-sans-arabic/noto-sans-arabic-arabic-wght-normal.woff2
```

SHA-256 of the font files:

```text
3100e775e8616cd2611beecfa23a4263d7037586789b43f035236a2e6fbd4c62  inter/inter-latin-wght-normal.woff2
34b9c504cab7a73e37b746343a449132e56cf7b5481af2cb81dc74dcff25c956  inter/inter-latin-ext-wght-normal.woff2
99d6c78e043710d4f83ed90716779798b7b04eb690f73e0ad0e8f32d1f0e98c2  fredoka/fredoka-latin-wght-normal.woff2
18a1723c878c0d8acc2e45a108fd62fbb976e408337804afa2908982fac13e2a  fredoka/fredoka-latin-ext-wght-normal.woff2
18b2a1a39a2fa298b0ba5390aca68462669826c90925656f1c1f6796e0e1bbaf  atkinson-hyperlegible-next/atkinson-hyperlegible-next-latin-wght-normal.woff2
7dae0c6c66af1aec82e096186aeb1f0e6fa36ab8061ed65422f2b7daf4dd93f3  atkinson-hyperlegible-next/atkinson-hyperlegible-next-latin-ext-wght-normal.woff2
2706b1ee4f452e744ea91f7e4908cbde9c5d35521bf5ffffc71a382a2de89613  atkinson-hyperlegible-mono/atkinson-hyperlegible-mono-latin-wght-normal.woff2
3fa1fa7e990377c87018d62f356cc42b8db39fd88cee5724431e9f0d63b7f32f  atkinson-hyperlegible-mono/atkinson-hyperlegible-mono-latin-ext-wght-normal.woff2
```

An app that ships aui's fonts or icons ships their licence texts with them.

**mazika's themes.** `tokens/graphite.json`, `tokens/sticker-deck.json` and the track identities in `tokens/shared.json` are mazika's theme data (mazika@65e3488, `src/themes/`), shared through aui under MIT with the owner's OK (`DECISIONS.md`, 2026-12-12).

## JUCE

`toolbox/` makes windows and plugins with JUCE 9.0.6 (`654bdbc7a9db0dae90849b44abe91f339e9f0768`), licensed AGPLv3 or under a JUCE licence. It is fetched when something is built. None of it is in this repository, and neither the kit nor `audio-shelld` uses it. **A plugin or an app made with the toolbox contains JUCE, so whoever gives one away needs a licence that covers it.** The VST3 SDK that JUCE carries is MIT. The Audio Unit SDK it carries is Apache-2.0.

## The server's crates

`audio-shelld` is a program of its own; the kit ships none of this. `server/Cargo.lock` pins every crate it pulls in. These are the ones it names, unmodified, from crates.io:

| Crate | Version | Licence |
|---|---|---|
| `axum` | 0.8.9 | MIT |
| `getrandom` | 0.2.17 | MIT OR Apache-2.0 |
| `getrandom` | 0.4.4 | MIT OR Apache-2.0 |
| `include_dir` | 0.7.4 | MIT |
| `reqwest` | 0.13.5 | MIT OR Apache-2.0 |
| `serde` | 1.0.228 | MIT OR Apache-2.0 |
| `serde_json` | 1.0.157 | MIT OR Apache-2.0 |
| `subtle` | 2.6.1 | BSD-3-Clause |
| `tokio` | 1.55.1 | MIT |
| `url` | 2.5.9 | MIT OR Apache-2.0 |
