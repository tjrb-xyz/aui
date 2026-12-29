// SPDX-License-Identifier: MIT
// Takes the icons named in NAMES from an unpacked @phosphor-icons/core package into
// icons/phosphor.json: node scripts/take-icons.mjs <package folder>
// To add one, name it here and run this again. The drawings are kept as they are published.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const NAMES = [
  "bell", "books", "broom", "cassette-tape", "church", "cloud", "desktop", "dots-six-vertical",
  "download-simple", "drop", "ear", "equalizer", "eraser", "export", "faders", "flame", "folder",
  "funnel", "gauge", "gear", "ghost", "grid-four", "guitar", "headphones", "hourglass", "lightning",
  "magic-wand", "magnet", "metronome", "microphone", "microphone-stage", "music-notes",
  "paper-plane-tilt", "piano-keys", "playlist", "plus", "puzzle-piece", "radio", "repeat",
  "rewind", "robot", "scissors", "shuffle", "sidebar-simple", "sliders", "snowflake", "speaker-high", "spiral",
  "stack", "tag", "user-sound", "vinyl-record", "warning", "wave-sawtooth", "wave-sine", "wave-square",
  "wave-triangle", "waveform", "wind", "x",
];

/** The path of one drawing: plain paths on a 256-unit square, joined when there are several. */
function path(dir, name, weight) {
  const svg = readFileSync(join(dir, "assets", weight, `${name}-${weight}.svg`), "utf8");
  const m = svg.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 256 256" fill="currentColor">((?:<path d="M[^"]+"\/>)+)<\/svg>\s*$/);
  if (!m) throw new Error(`${name}-${weight}.svg isn't plain paths on a 256-unit square.`);
  return [...m[1].matchAll(/d="([^"]+)"/g)].map((p) => p[1]).join("");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: node scripts/take-icons.mjs <unpacked @phosphor-icons/core>");
  const { name, version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const icons = Object.fromEntries([...NAMES].sort().map((n) => [n, { bold: path(dir, n, "bold"), fill: path(dir, n, "fill") }]));
  writeFileSync(join(root, "icons", "phosphor.json"), JSON.stringify({ $comment: `The bold and fill drawings of these icons from ${name} ${version}, MIT (icons/phosphor-LICENSE.txt). Written by scripts/take-icons.mjs.`, icons }, null, 2) + "\n");
  console.log(`${NAMES.length} icons from ${name} ${version}`);
}
