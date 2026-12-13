# aui: requests from the projects

**Status:** ongoing. Every part or change a project asks for is logged here, newest first, with who asked and where it stands. A part is built once in aui and released to every app; an app never keeps its own copy of a part.

| Date | From | Request | Status |
|---|---|---|---|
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
