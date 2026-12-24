// SPDX-License-Identifier: MIT
// Generated CSS and the parts' cascade: precomputed colours only, every part rule inside
// @layer aui, every selector scoped to aui's own classes, and dist/ in step with its sources.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll, PARTS } from "../scripts/build.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const built = buildAll();

/** Top-level blocks of a stylesheet: [prelude, body] pairs. */
export function blocks(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out = [];
  let depth = 0;
  let start = 0;
  let prelude = "";
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "{") {
      if (depth === 0) {
        prelude = text.slice(start, i).trim();
        start = i + 1;
      }
      depth++;
    } else if (text[i] === "}") {
      depth--;
      if (depth === 0) {
        out.push([prelude, text.slice(start, i)]);
        start = i + 1;
      }
    }
  }
  assert.equal(depth, 0, "braces balance");
  return out;
}

/** Splits a selector list at commas outside parentheses. */
function splitTop(list) {
  const out = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

test("generated tokens: no light-dark(), no color-mix(), colours are uppercase #RRGGBB", () => {
  const css = built["tokens.css"];
  assert.ok(!css.includes("light-dark("));
  assert.ok(!css.includes("color-mix("));
  const hexes = css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? [];
  assert.ok(hexes.length > 1000);
  assert.deepEqual(hexes.filter((h) => !/^#[0-9A-F]{6}$/.test(h)), []);
});

test("aui.css is one @layer aui block", () => {
  const top = blocks(built["aui.css"]);
  assert.equal(top.length, 1);
  assert.equal(top[0][0], "@layer aui");
});

test("every part selector is scoped to an aui class or a track", () => {
  const bad = [];
  for (const part of PARTS) {
    const css = readFileSync(join(root, "css", `${part}.css`), "utf8");
    const walk = (list) => {
      for (const [prelude, body] of list) {
        if (prelude.startsWith("@media") || prelude.startsWith("@supports")) walk(blocks(body));
        else if (prelude.startsWith("@")) bad.push(`${part}: ${prelude}`);
        else for (const sel of splitTop(prelude)) if (!/\.aui-|\[data-track/.test(sel)) bad.push(`${part}: ${sel.trim()}`);
      }
    };
    walk(blocks(css));
  }
  assert.deepEqual(bad, []);
});

test("every colour in a part is a token", () => {
  const bad = [];
  for (const part of PARTS) {
    const css = readFileSync(join(root, "css", `${part}.css`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    for (const m of css.matchAll(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(|\bcolor-mix\(|\blight-dark\(/g)) bad.push(`${part}: ${m[0]}`);
  }
  assert.deepEqual(bad, []);
});

test("every variable a part reads is defined by the tokens (or is the part's own input)", () => {
  // Defined by the tokens, or by a part for its own use (a direction-dependent offset).
  const defined = new Set([...(built["tokens.css"] + built["aui.css"]).matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  const ownInputs = new Set(["--cols", "--pad-aspect", "--value", "--knob", "--trk", "--trk-tint", "--trk-line", "--aui-icon", "--aui-icon-on"]);
  const missing = new Set();
  for (const m of built["aui.css"].matchAll(/var\((--[a-z0-9-]+)/g)) if (!defined.has(m[1]) && !ownInputs.has(m[1])) missing.add(m[1]);
  assert.deepEqual([...missing], []);
});

test("icons.css has both drawings of every icon, inside @layer aui, and fetches nothing", () => {
  const names = JSON.parse(built["icons.json"]);
  assert.ok(names.length >= 40);
  const [[layer, body], ...rest] = blocks(built["icons.css"]);
  assert.deepEqual([layer, rest], ["@layer aui", []]);
  const rules = blocks(body);
  assert.deepEqual(rules.map(([p]) => p), names.map((n) => `.aui-icon[data-icon="${n}"]`));
  for (const [p, decl] of rules) {
    const urls = [...decl.matchAll(/--aui-icon(?:-on)?: url\("([^"]+)"\)/g)].map((m) => decodeURIComponent(m[1]));
    assert.equal(urls.length, 2, p);
    assert.ok(urls.every((u) => /^data:image\/svg\+xml,<svg xmlns='http:\/\/www\.w3\.org\/2000\/svg' viewBox='0 0 256 256'><path d='M[^'<>]+'\/><\/svg>$/.test(u)), p);
    assert.notEqual(urls[0], urls[1], `${p}: on and off differ in shape`);
  }
});

test("dist/ is in step with its sources", () => {
  for (const [name, text] of Object.entries(built)) {
    assert.ok(existsSync(join(root, "dist", name)), `dist/${name} exists`);
    assert.equal(readFileSync(join(root, "dist", name), "utf8"), text, `dist/${name} is current: run node scripts/build.mjs`);
  }
  const fonts = readdirSync(join(root, "dist", "fonts"));
  assert.equal(fonts.length, 9, "four latin faces in two subsets, and the Arabic face");
});

test("the scope check fails a planted global rule", () => {
  const list = blocks("body { color: red } .aui-x { color: blue }");
  assert.equal(list.filter(([p]) => !/\.aui-/.test(p)).length, 1);
});
