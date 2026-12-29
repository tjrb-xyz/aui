# aui's builds

Status: set up, 2026-12-24. The owner: "Is there a way to run all of my builds in my computer as a pipeline for now?" and "can we apply that build process to all the tjrb-xyz active projects we have?"

aui's checks run on the owner's Mac, not on GitHub's machines. The Mac fetches the repository, runs `.github/workflows/ci.yml` for each pushed branch in a Linux container (OrbStack), and posts the result on the commit as `bana` and `bana/check`.

## What runs

- `node scripts/build.mjs --check`: `dist/` and `aui-docs/PARTS.md` match their sources.
- `node --test`: every test in `test/`. The browser tests need Playwright and skip themselves without it, so the workflow installs it and fails when any test is skipped.
- The `server` job: `cargo fmt`, Clippy and the tests in `server/`, then `node server/e2e/shell.mjs`, the shell in a browser.

The first two also run by hand in a checkout with Node 22. The browser tests join in when Playwright is on the machine.

## Rules

- **GitHub starts nothing.** The workflow's only trigger is `workflow_dispatch`.
- **No stranger's code runs on the Mac.** aui is public, but the Mac builds only branches of this repository, and only people with write access can push one. It never fetches a pull request from a fork.
- **The jobs get no token** (`daemon.token = none`), and they run in the container only. aui has no macOS job. Keep it so while the repository is public.
- **The workflow depends on no build tool of ours.** Its steps are plain GitHub Actions. `.github/bana.conf` holds the only settings for [bana](https://github.com/tjrb-xyz/bana), which runs the builds on the Mac.
