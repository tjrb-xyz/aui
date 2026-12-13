// SPDX-License-Identifier: MIT
// appearance: settings on <html>, storage that fails safely, and a host's theme taken carefully.
import { test } from "node:test";
import assert from "node:assert/strict";
import { apply, applyHostTokens, readTokensMessage, load } from "../js/appearance.mjs";

function fakeRoot() {
  const attrs = new Map();
  const style = new Map();
  return {
    attrs,
    style: { setProperty: (k, v) => style.set(k, v), map: style },
    setAttribute: (k, v) => attrs.set(k, v),
    removeAttribute: (k) => attrs.delete(k),
    ownerDocument: null,
  };
}

test("apply sets known settings, removes system, refuses the rest with a sentence", () => {
  const root = fakeRoot();
  root.setAttribute("data-mode", "dark");
  const errors = [];
  const done = apply({ theme: "mazika", mode: "system", tint: "purple" }, { root, onError: (e) => errors.push(e) });
  assert.deepEqual(done, { theme: "mazika", mode: "system" });
  assert.equal(root.attrs.get("data-theme"), "mazika");
  assert.equal(root.attrs.has("data-mode"), false);
  assert.equal(errors.length, 1);
  assert.match(errors[0].sentence, /tint setting "purple" is not one of neutral, cool, warm/);
  assert.equal(errors[0].source, "aui.appearance");
});

test("a ui.tokens message is read plain, as an envelope, or as JSON text; anything else is not one", () => {
  const body = { scheme: "dark", tokens: { "--aui-bg": "#202020" } };
  assert.deepEqual(readTokensMessage({ type: "ui.tokens", ...body }).tokens, body.tokens);
  assert.deepEqual(readTokensMessage({ protocol: 1, type: "ui.tokens", from: "core", id: "1", body }), body);
  assert.deepEqual(readTokensMessage(JSON.stringify({ protocol: 1, type: "ui.tokens", body })), body);
  assert.equal(readTokensMessage({ type: "ui.view" }), null);
  assert.equal(readTokensMessage("not json"), null);
});

test("a host's tokens: plain custom properties only, scheme picks the mode", () => {
  const root = fakeRoot();
  const errors = [];
  const r = applyHostTokens(
    { scheme: "dark", theme: "graphite", tokens: { "--aui-bg": "#202020", "--aui-accent": "#F7AC55", "--x": "red; } body { display:none", color: "red" } },
    { root, onError: (e) => errors.push(e) },
  );
  assert.equal(r.tokens, 2);
  assert.equal(root.attrs.get("data-mode"), "dark");
  assert.equal(root.attrs.get("data-theme"), "graphite");
  assert.equal(root.style.map.get("--aui-bg"), "#202020");
  assert.equal(root.style.map.has("--x"), false);
  assert.match(errors[0].sentence, /2 of the host's theme values were not plain CSS custom properties/);
});

test("mazika's own token names (--mz-*) land on aui's (--aui-*)", () => {
  const root = fakeRoot();
  const r = applyHostTokens({ tokens: { "--mz-accent": "#F7AC55", "--aui-bg": "#202020" } }, { root });
  assert.equal(r.tokens, 2);
  assert.equal(root.style.map.get("--aui-accent"), "#F7AC55");
  assert.equal(root.style.map.has("--mz-accent"), false);
});

test("storage that throws gives the defaults and a sentence", () => {
  const saved = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => { throw new Error("denied"); } };
  const errors = [];
  try {
    assert.deepEqual(load("x", { onError: (e) => errors.push(e) }), {});
  } finally {
    globalThis.localStorage = saved;
  }
  assert.equal(errors.length, 1);
  assert.equal(errors[0].cause, "Error: denied");
});
