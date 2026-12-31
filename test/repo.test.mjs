// SPDX-License-Identifier: MIT
// The repository: provenance for every file, MIT headers on every source file, no
// audio-ui names outside the credit, and no app policy words in aui's names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildAll } from "../scripts/build.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
const ledger = JSON.parse(readFileSync(join(root, "aui-docs", "provenance.json"), "utf8"));

test("every file has a provenance row, every row a file, and none is the fork's", () => {
  const rows = new Map(ledger.files.map((r) => [r.path, r]));
  assert.deepEqual(files.filter((f) => !rows.has(f)), [], "files without a row");
  assert.deepEqual(ledger.files.filter((r) => !existsSync(join(root, r.path))).map((r) => r.path), [], "rows without a file");
  assert.deepEqual(ledger.files.filter((r) => /fork/.test(r.origin)).map((r) => r.path), []);
  for (const r of ledger.files) assert.ok(["new", "ported", "third-party", "generated"].includes(r.origin), `${r.path}: origin ${r.origin}`);
});

test("every source file says it is MIT", () => {
  const sources = files.filter((f) => /^(css|js|scripts|test|gallery|shell|sdk|server|toolbox)\//.test(f) && /\.(css|mjs|js|html|rs|ftl|cpp|h|cmake|entitlements)$|CMakeLists\.txt$/.test(f));
  assert.ok(sources.length > 10);
  assert.deepEqual(sources.filter((f) => !readFileSync(join(root, f), "utf8").includes("SPDX-License-Identifier: MIT")), []);
});

export const BANNED = /audioui|audio-ui|@cutoff|\bcutoff\b|tylium/i;
test("no audio-ui names outside the README's credit and aui-docs", () => {
  // This test file holds the pattern itself; README, CLAUDE.md and aui-docs credit or record history.
  const shipped = files.filter((f) => !f.startsWith("aui-docs/") && !["README.md", "CLAUDE.md", "test/repo.test.mjs"].includes(f) && !f.endsWith(".woff2"));
  assert.deepEqual(shipped.filter((f) => BANNED.test(readFileSync(join(root, f), "utf8"))), []);
  const readme = readFileSync(join(root, "README.md"), "utf8").split("\n").filter((l) => BANNED.test(l));
  assert.equal(readme.length, 1, "one credit line");
});

test("no take, keep or star in aui's class names, variables or exports", () => {
  const built = buildAll();
  const names = [
    ...built["aui.css"].matchAll(/\.(aui-[a-z0-9_-]+)/g),
    ...built["tokens.css"].matchAll(/(--[a-z0-9-]+)\s*:/g),
    ...built["appearance.mjs"].matchAll(/^export (?:const|function) (\w+)/gm),
    ...built["controls.mjs"].matchAll(/^export (?:const|function) (\w+)/gm),
  ].map((m) => m[1]);
  assert.deepEqual(names.filter((n) => /(^|[-_])(take|keep|star)s?($|[-_])|^(take|keep|star)/i.test(n)), []);
});

test("the names check fails a planted name", () => {
  assert.ok(BANNED.test("import x from '@cutoff/audio-ui-react'"));
});
