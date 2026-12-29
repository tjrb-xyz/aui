// SPDX-License-Identifier: MIT
// What a real app's own build does: the page's files in one folder. Here they come from this repository.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const to = join(here, "build", "page");
mkdirSync(to, { recursive: true });
for (const file of ["index.html", "beep.mjs"]) copyFileSync(join(here, "page", file), join(to, file));
for (const file of ["tokens.css", "aui.css"]) copyFileSync(join(here, "../../dist", file), join(to, file));
copyFileSync(join(here, "../../sdk/js/audio-shell.mjs"), join(to, "audio-shell.mjs"));
