# aui: requests from the projects

**Status:** ongoing. Every part or change a project asks for is logged here, newest first, with who asked and where it stands. A part is built once in aui and released to every app; an app never keeps its own copy of a part.

| Date | From | Request | Status |
|---|---|---|---|
| 2026-12-19 | la7za (lilly: "can you change the UI to match the rest of the parts under the shared UI library") | The parts la7za's screens kept building by hand: a track row with its place in the order, a cover and an artist; covers and a list's mosaic; a side list of lists or libraries with counts and drop targets; a selection bar; a second row in the app bar for the places inside a view. | Built: `cover` and `nav` parts; rows take anything before their main part (`__num`, a cover), `__by`, `data-wrap` and `data-drop="before"`; `.aui-selbar`; `.aui-appbar__sub`; a side list that turns into a sideways row on a phone (`data-flow="auto"`). Rows are laid out with flex now, so an app that gave `.aui-row` its own grid columns also sets `display: grid`. la7za takes them on `claude/project-thread-lnb64p`. |
| 2026-12-16 | la7za (lilly: "see the patch relative to others … in the starting side of the screen depending on i18n … use same language values across the uis, app(s), sdk(s) and apis") | Words in any language from one source, for every surface; parts that follow the page's direction; the words of a synth sound and of comparing two sounds. | Built: Fluent catalogs (`i18n/en`, `i18n/ar` as a draft) with `aui.ftl` and the shared `sound.ftl`, `i18n.js` (`createL10n`, `negotiate`, `applyLocale`, `autonym`), Fluent's bundle as `fluent-bundle.js`, the Arabic face in every family, logical sides in every part, a mirrored knob, and the Look menu in the page's language. Guide: `aui-docs/I18N.md`. |
| 2026-12-16 | la7za (lilly: "update the sampler UI to match the design system of mazika with support for skins and themeing") | The Sampler in mazika's skins: its waveform, pads, step grid and the rebuilt synth's values, and a way to switch skins from the Sampler itself. | Built: the **Pip** skin (mazika's third: Sticker Deck with a Lilac accent), a `--aui-face` token per skin, four parts (`knob`, `steps`, `wave`, `menu`) and `controls.js` (`knob`, `drawWave`, `mountLook`), plus `auiAppearance.watch()` so canvases redraw when the look changes. la7za takes them on `claude/project-thread-lnb64p`. |
| 2026-12-13 | lilly (owner) | Use aui's own prefix, `--aui-` and `.aui-`, not mazika's `--mz-` (Q-07). | Done: every token, class and the `auiAppearance` global renamed; a host's `--mz-*` tokens are still taken. la7za re-synced. |
| 2026-12-12 | la7za (lilly, "la7za being a mazika app") | Use mazika's design language and underlying UI system, so la7za looks and behaves native inside mazika and on its own. Needs: the theme tokens (Graphite, Sticker Deck), an app bar with view tabs, buttons with a lit state, fields, segmented controls, tags and tag pills, panels, dense list rows with a playing row, toast, banner, side sheet, switch, drum pads, a value bar, a well for waveforms and grids, and a way to take the host's theme (`ui.tokens`) when mazika frames la7za. | Built: tokens, parts, `appearance.js`, gallery. la7za adopts them on its branch `claude/project-thread-lnb64p`. While adopting, two more: `.aui-native` (bare fields of a plain HTML page take the field look) and `.aui-range` (a token-coloured slider). |

## How to ask

Say which app needs it, what the part must show and do, and which states it has. The answer lands in `css/`, in `aui-docs/PARTS.md` (generated), in the gallery, and in this table.

## How an app takes aui

1. Copy `dist/` from a pinned aui commit into the app (la7za: `scripts/sync-aui.sh`).
2. Link `fonts.css`, `tokens.css` and `aui.css`, in that order. A page with many bare `<input>`s can put `class="aui-native"` on `<body>` instead of a class on each. aui's rules sit in `@layer aui`, so the app's own rules win where they overlap.
3. Put the settings on `<html>` (`data-theme`, `data-mode`, …), with `appearance.js` or by hand, before first paint.
4. Build the DOM each part's contract names (`aui-docs/PARTS.md`). Use the tokens (`var(--aui-…)`) for the app's own layout.
5. Inside a host, pass the host's `ui.tokens` to `auiAppearance.applyHostTokens`.
6. Parts that need a script (a knob, a waveform, the Look menu) come from `controls.js`; load `fluent-bundle.js`, `appearance.js` and `i18n.js` before it. A canvas does not follow CSS, so redraw it from `auiAppearance.watch()`.
7. Words come from the catalogs in `dist/i18n/`: the page, the server and the command line read the same files (`aui-docs/I18N.md`).
