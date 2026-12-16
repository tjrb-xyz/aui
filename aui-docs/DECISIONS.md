# aui: the owner's decisions

Each entry is the owner's answer, verbatim and dated, with the question in brackets. Newer entries win over older ones and over `REQUIREMENTS.md` where they differ.

---

## 2026-12-16

**[What should la7za's Sampler look like?]** The owner, in the la7za project:

> "can you update the sampler UI to match the design system of mazika with support for skins and themeing"

mazika's skins are Graphite, Sticker Deck and Pip (its ux-spec §9), so aui ships Pip too, as data on the same terms as the other two (2026-12-12): Sticker Deck with Pip's Lilac accent family. Each skin draws its own face for the parts that look different per skin (a knob, a waveform, a step grid), through variant tokens and `--aui-face`; no part names a skin.

## 2026-12-13

**[Q-07: Which prefix should the shared kit's tokens and CSS classes use?]** The owner chose **"aui's own: --aui- and .aui-"**.

Tokens are `--aui-*`, classes `.aui-*`, and the script's global is `auiAppearance` (`PREFIX` in `scripts/gen-tokens.mjs` and `js/appearance.mjs`). mazika's CSS reads `--mz-*` today: a host that sends those names in `ui.tokens` has them taken as aui's, and mazika maps onto `--aui-*` when it switches to aui (Q-06). The published package name and scope (the rest of Q-02) are still open.

## 2026-12-12

**[What is aui for, across projects?]** The owner, in the la7za project:

> "ultimately i would like to maintain a UI thread common to the different mazika apps, that's why i also started the aui (audio-ui) project. It needs to be ongoing and constantly update per the requests of the different projects and provide reusable elements"

So aui is the one place where the mazika apps' shared UI lives: mazika itself, la7za, audio-engine's optional UI, synthctrlr and the apps that follow. A project asks for a part; aui builds it once, and every app takes it from here. Requests are logged in `aui-docs/REQUESTS.md`.

**[Q-01: Which licence should aui, the shared UI kit, use?]** The owner chose **"MIT"**.

aui's own code is MIT (`LICENSE`). GPL-3.0-only mazika, la7za under whatever licence it takes, MIT extensions and synthctrlr's plugins can all bundle it. Third-party parts keep their own licences (`aui-docs/THIRD-PARTY.md`).

**[Should aui hold mazika's Graphite and Sticker Deck themes for every app?]** The owner chose **"Yes, share them via aui"**, with this consequence on the card: "You confirm you own mazika's theme tokens; aui ships Graphite and Sticker Deck, so la7za looks like mazika even outside it."

This replaces REQUIREMENTS §1.3 "Not a theme owner" and AUI-028 ("aui ships one neutral default theme"). aui ships the mazika family's themes as data (`tokens/`), Graphite first, and mazika takes them from aui when it switches (Q-06).
