// SPDX-License-Identifier: MIT
// The brand part: one drawing in two places, its green readable on every surface, and the
// name standing alone (tjrb.xyz is an alias, not a company).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadThemes } from "../scripts/gen-tokens.mjs";
import { check } from "./contrast.test.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const svg = readFileSync(join(root, "brand", "tjrb-xyz.svg"), "utf8");
const css = readFileSync(join(root, "css", "brand.css"), "utf8");
const { shared, graphite, sticker, pip } = loadThemes();

test("the part draws the same mark as brand/tjrb-xyz.svg", () => {
  const box = svg.match(/viewBox="([^"]+)"/)[1];
  for (const shape of ["ink", "shade"]) {
    const path = svg.match(new RegExp(`id="${shape}"[^>]* d="([^"]+)"`))[1];
    const url = css.match(new RegExp(`--aui-brand-${shape}: url\\("([^"]+)"\\)`))[1];
    assert.equal(decodeURIComponent(url), `data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='${box}'><path d='${path}'/></svg>`, shape);
  }
  assert.deepEqual([...new Set(svg.match(/#[0-9A-Fa-f]{6}/g))], [shared.brand.ink]);
});

// The mark keeps its own green where it can: 2.8 on Sticker Deck's paper, with its name beside it in
// text-2. Graphite's greys get the darker green, which meets the floor for graphics.
test("the mark reads on every surface it stands on", () => {
  const low = [];
  for (const [name, theme, floor] of [["Graphite", graphite, 3], ["Sticker Deck", sticker, 2.8], ["Pip", pip, 2.8]]) {
    for (const [id, p] of Object.entries(theme.palettes)) low.push(...check(p.colours, [["brand", "brand", ["bg", "surface", "surface-raised"], floor]]).map((f) => `${name} ${id}: ${f}`));
  }
  assert.deepEqual(low, []);
});

test("the name stands alone: no company words in the gallery's brand", () => {
  const gallery = readFileSync(join(root, "gallery", "index.html"), "utf8");
  const brands = [...gallery.matchAll(/<(a|span) class="aui-brand"[\s\S]*?<span class="aui-brand__name">([^<]*)<\/span><\/\1>/g)].map((m) => m[2]);
  assert.deepEqual([...new Set(brands)], ["tjrb.xyz"]);
});
