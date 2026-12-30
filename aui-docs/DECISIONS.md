# aui: the owner's decisions

Each entry is the owner's answer, verbatim and dated, with the question in brackets. Newer entries win over older ones and over `REQUIREMENTS.md` where they differ.

---

## 2026-12-30 (packages)

**[What is part of audio-shell, and what is installed into it?]** The owner:

> "I want this process to be modular, where dsper is a package, and audio-engine is a part of audio-shell, while, sadaf is another package, installed together with dsper."

So audio-engine lies beside audio-shelld and starts with it. dsper is a package of kind `app`, sadaf one of kind `driver`, and dsper names sadaf in `with`: installing dsper brings both. The reading here, not confirmed by the owner: installing sadaf's package only puts its files in place, and the driver goes onto the Mac when the person picks sadaf in the sound setup.

## 2026-12-30 (the first run)

**[What does the first run ask about sound?]** The owner:

> "on the initial wizard, user should be asked if they want to use DSPER or simply use the current audio device. If a user wants to use DSPER, they could either install sadaf to help them set their inputs and outputs for aggregation or simply use another loopback / physical device. If a user decides to use sadaf, audio-shell should take care of the installation process of sadaf and then show its initial sadaf wizard for setting up inputs outputs. Otherwise if another loopback or physical device is chosen the setup is skipped, but could always be restarted / edited from audio-shells settings"

So the first question is audio-shell's own, and it is kept for the computer. dsper's setup opens only when sadaf is chosen. This session's reading: "another device" opens dsper at Interfaces, where the device is picked. The driver is installed through audio-engine, whose own page asks the person to allow it.

## 2026-12-29 (the toolbox)

**[How should la7za's main branch be built as a plugin?]** The owner, in la7za's project:

> "It should show its interface under DAWS (VST) but also under audio-shell. The base build should be for audio-shell but there should be a universal toolchain helping us compile such audio shell apps into VSTs and AUs via JUCE"

> "Same tool chain should be used to build apps, and should be part of the audio-shell toolbox since essentially they all should be audio-shell apps"

> "mazika is another app that should compile with the tool chain"

> "When running under local audio-shell each of these apps would have separate server process running locally which can be shared externally as mentioned previously on aui / audio-shell"

> "Makec step by step documentation of the process with findings so that it could used and tweaked by mazika's agents and team later"

> "This should be under aui"

> "keep private details on each respective repo which it belongs to as additional context for now"

So `toolbox/` makes everything from one `audio-shell.json`, and `toolbox/GUIDE.md` is the documentation. audio-shell runs each packaged app as a process of its own. JUCE is fetched when something is built and is never in this repository.

## 2026-12-29 (night)

**[How should the shell and its apps look, and where do the apps stand?]** The owner, after seeing dsper's setup in the shell:

> "You've changed the design language completely I want it to match the la7za and mazika "Ableton-feel" but it should be themable as well. I also want the different apps running in audio shell to appear either on the left, right or bottom bars, which could be changed in the setting as well as collapsed"

So nothing in the shell has a look of its own: every page is drawn with the kit's parts and tokens, as la7za and mazika are, and every skin works. The row of tabs is replaced by an app bar at the left, the right or the bottom, set in the settings and folded to its icons there or with the button at its end. Where it stands is kept on each device. That a narrow window starts with it at the bottom is this session's choice.

## 2026-12-29 (evening)

**[What do dsper, sadaf and audio-engine become in the shell?]** The owner:

> "audio-engine should be part of audio-shell, and sadaf should be installed for additional features (DSP, loopback, device aggregration) but not mandatory"

> "dsper is an audio shell plugin just like mazika or la7za, however, its main purpose is to control sadaf. sadaf unlike the others is daemon. daemons are audio processes running in the background"

So the shell starts audio-engine and keeps it running. It stays a program of its own: this repository is public and MIT, audio-engine's licence isn't chosen, and none of its code is here. An app can name the daemons it controls, and those stand in the top bar. This replaces the earlier reading of dsper itself as a daemon. dsper's setup, where sadaf can be installed or skipped, opens on the first run.

## 2026-12-29 (later)

**[How does the shell's window work?]** The owner, after seeing the first version:

> "The tab names should mention server name if off the local server. If locally should show local icon. SHould have also a "+" to add more apps. daemons like "dsper" should mimic almost like top status menu of an operating system. The audio-shell is rather a whole ecosystem than a single project / task to be done at once."

> "The icon for the audio shell would be a wave form running from input through the screen to an output speaker. I want you to update the design UI to support themes like with la7za and mazika."

So the shell has a bar like a system's own, with the daemons at its end, and a row of tabs with "+" under it. The icon is `brand/audio-shell.svg`, with the tjrb.xyz mark at its lower right as on every app's. The skins are the kit's three, for the shell and every app in it. `SHELL.md` is now a set of tracks, not one list of steps.

## 2026-12-29

**[What should aui become?]** The owner, starting the audio-shell project:

> "I would like to shape aui as a sort of shell for audio apps. Hence, called "audio-shell"."

> "The idea is that we connect to different "audio-shell" apps locally or to other remote supporting servers (hosted la7za, mazika, and more)."

> "This will require to base the UI and basic primitive SDK and API calls into "audio-shell" from mazika and la7za, so that, "audio-shell" holds most of the common basically functionality as well as the shared underlying audio-server. This will expand aui to be a complete shell with server."

> "I would like to keep all the UI work and refactor it into the appropriate places, as well as the inputs / output setup and wizard being a part of dsper and installed as an app / server into audio-shell. audio-shell server can be made to be accessed both locally and remotely (publicly or over Tailnet) with option to stream audio mix and / or individual stems away. This will also be the part that builds on the multiplayer capabilities since its accessed through the shell, locally and / or remotely for sharing session, with option to keep version controlled copy remotely shared between all participants."

So this repository holds the kit and the shell (`SHELL.md`). The kit's own rule, presentation only, still holds for `tokens/`, `css/` and `js/`; the shell's server and page are where network and storage live. Reading "the shared underlying audio-server" as audio-engine, reached over its API, is this session's, not the owner's.

## 2026-12-27 (later)

**[Where does the tjrb.xyz mark go?]** The owner, in the la7za project, after seeing the first pull requests:

> "I want it always near the product logo"

> "even as a small watermark on the icon of each app is better"

So the mark is a small watermark on each app's own icon, and the name "tjrb.xyz" stands right beside the app's name. `css/brand.css` has the rule. An app with no icon (aui's gallery) shows the mark beside its name.

## 2026-12-27

**[Which name do the projects carry?]** The owner, in the la7za project, with a picture of the mark:

> "Can you also add the "tjrb.xyz" logo as well as the wording to all of our projects? it is not a company just an alias / entity. You have it on github."

So aui has a `brand` part: the mark and the name "tjrb.xyz", beside an app's own name and smaller than it. It is an alias, so nothing around it says company: no "Inc.", no ©, no "a … company". The drawing is `brand/tjrb-xyz.svg`, redrawn as curves from the tjrb-xyz GitHub avatar.

## 2026-12-16

**[How should the Sampler show a patch among others, and in which languages?]** The owner, in the la7za project:

> "we need in this interface to see the patch relative to others, use a similarity algorithm to rank a list and display a list of these patch in the starting side of the screen depending on i18n - take i18n into account as part of accessibility try to minimize duplication and use same language values across the uis, app(s),sdk(s) and apis"

So every word has one id in a Fluent catalog, and the same files serve the browser, the servers, the command lines, MCP tools and SDKs (`aui-docs/I18N.md`). aui holds its own words and the sound vocabulary the apps share (`sound.ftl`); an app holds its own. "The starting side" is the inline start: parts use logical sides and mirror on a right-to-left page, except time (a step grid, a waveform), which runs left to right in every language. Arabic is the first right-to-left language, as a draft for review.

## 2026-12-16 (earlier)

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
