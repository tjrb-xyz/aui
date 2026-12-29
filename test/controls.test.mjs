// SPDX-License-Identifier: MIT
// controls and skins in a real browser (the preinstalled Chromium through Playwright): the knob's
// keys, drag and reset; drawWave in each face; the Look menu; watch(); Pip's tokens.
// Skipped, with the reason, where Playwright or its browser is missing.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { buildAll } from "../scripts/build.mjs";

let chromium = null;
let why = "";
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch (e) {
  why = `Playwright is not installed here (${e.code ?? e.message})`;
}

const built = buildAll();
let browser = null;
let page = null;

before(async () => {
  if (!chromium) return;
  try {
    browser = await chromium.launch();
  } catch (e) {
    why = `Chromium did not start: ${String(e.message).split("\n")[0]}`;
    return;
  }
  page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // A page with an origin of its own, so it has localStorage; nothing leaves the machine.
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body class="aui-app"><div id="box"></div><button class="aui-btn" id="look"></button></body></html>`;
  await page.route("http://aui.test/**", (route) => route.fulfill({ body: html, contentType: "text/html" }));
  await page.goto("http://aui.test/");
  await page.addStyleTag({ content: built["tokens.css"] + built["aui.css"] });
  for (const file of ["fluent-bundle.js", "appearance.js", "i18n.js", "controls.js"]) await page.addScriptTag({ content: built[file] });
  assert.deepEqual(errors, []);
});
after(async () => {
  await browser?.close();
});

/** A test that needs the browser; it is skipped, with the reason, where there is none. */
const btest = (name, fn) =>
  test(name, async (t) => {
    if (!page) return t.skip(why || "no browser");
    await fn();
  });

btest("Pip is Sticker Deck's face with a Lilac accent, light and dark; Graphite is flat", async () => {
  const read = (theme, mode) =>
    page.evaluate(([theme, mode]) => {
      auiAppearance.apply({ theme, mode });
      const cs = getComputedStyle(document.documentElement);
      return ["face", "accent", "arc", "bg", "knob-size"].map((n) => cs.getPropertyValue(`--aui-${n}`).trim());
    }, [theme, mode]);
  assert.deepEqual(await read("pip", "light"), ["sticker", "#6A3DB8", "#6A3DB8", "#EEF1F8", "44px"]);
  assert.deepEqual((await read("pip", "dark")).slice(0, 3), ["sticker", "#C3A6FF", "#C3A6FF"]);
  const sticker = await read("mazika", "light");
  assert.equal(sticker[0], "sticker");
  assert.equal(sticker[1], "#3451D1");
  assert.deepEqual((await read("graphite", "dark")).filter((_, i) => i !== 1 && i !== 2 && i !== 3), ["flat", "32px"]);
});

btest("a knob: role and words, keys, Home and End, double-click back to the default, drag, disabled", async () => {
  const r = await page.evaluate(() => {
    const box = document.getElementById("box");
    box.replaceChildren();
    const changes = [];
    const k = auiControls.knob({ label: "Res", name: "Filter resonance", min: 0, max: 10, step: 0.5, value: 2, format: (v) => `Q ${v.toFixed(1)}`, onChange: (v) => changes.push(v) });
    box.append(k);
    const key = (key) => k.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    const out = { role: k.getAttribute("role"), name: k.getAttribute("aria-label"), text: k.querySelector(".aui-knob__value").textContent, value: getComputedStyle(k).getPropertyValue("--value").trim() };
    key("ArrowUp");
    out.up = [k.auiKnob.value, k.getAttribute("aria-valuetext")];
    key("End");
    out.end = k.auiKnob.value;
    key("PageDown");
    out.pageDown = k.auiKnob.value;
    k.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    out.reset = k.auiKnob.value;
    const rect = k.getBoundingClientRect();
    const opts = (y) => ({ bubbles: true, pointerId: 7, clientX: rect.x + 20, clientY: y, button: 0, isPrimary: true });
    k.dispatchEvent(new PointerEvent("pointerdown", opts(300)));
    out.dragging = "drag" in k.dataset;
    k.dispatchEvent(new PointerEvent("pointermove", opts(260)));
    k.dispatchEvent(new PointerEvent("pointerup", opts(260)));
    out.dragged = k.auiKnob.value;
    out.changes = changes;
    k.auiKnob.disable("Not heard");
    key("ArrowUp");
    out.disabled = [k.auiKnob.value, k.getAttribute("aria-disabled"), k.querySelector(".aui-knob__value").textContent];
    const log = auiControls.knob({ name: "Filter frequency", min: 20, max: 20000, scale: "log", value: Math.sqrt(20 * 20000) });
    out.logPos = +log.style.getPropertyValue("--value");
    return out;
  });
  assert.equal(r.role, "slider");
  assert.equal(r.name, "Filter resonance");
  assert.equal(r.text, "Q 2.0");
  assert.equal(r.value, "0.2");
  assert.deepEqual(r.up, [2.5, "Q 2.5"]);
  assert.equal(r.end, 10);
  assert.equal(r.pageDown, 5);
  assert.equal(r.reset, 2);
  assert.equal(r.dragging, true);
  assert.equal(r.dragged, 4, "40px up is a fifth of the travel");
  assert.deepEqual(r.changes, [2.5, 10, 5, 2, 4]);
  assert.deepEqual(r.disabled, [4, "true", "Not heard"]);
  assert.ok(Math.abs(r.logPos - 0.5) < 1e-3, `the geometric middle sits at the middle (${r.logPos})`);
});

btest("drawWave: Graphite fills the region with the arc; Sticker Deck tints it inside an ink outline", async () => {
  const draw = (theme) =>
    page.evaluate((theme) => {
      auiAppearance.apply({ theme, mode: "light" });
      const box = document.getElementById("box");
      box.replaceChildren();
      const c = document.createElement("canvas");
      c.className = "aui-wave";
      c.style.width = "200px";
      box.append(c);
      const peaks = Array.from({ length: 400 }, () => 0.2);
      auiControls.drawWave(c, { min: peaks.map((p) => -p), max: peaks, region: [0.25, 0.75], playhead: 0.5, normalise: false });
      const g = c.getContext("2d");
      const px = (x, y) => [...g.getImageData(x, y, 1, 1).data];
      const cs = getComputedStyle(document.documentElement);
      const rgb = (n) => {
        const h = cs.getPropertyValue(`--aui-${n}`).trim();
        return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(255);
      };
      return { inside: px(70, 10), outside: px(20, 10), edge: px(50, 10), playhead: px(100, 10), wave: px(70, 36), want: { arc: rgb("arc"), tint: rgb("accent-tint"), outline: rgb("outline"), playhead: rgb("playhead"), ink: rgb("on-arc") } };
    }, theme);
  const g = await draw("graphite");
  assert.deepEqual(g.inside, g.want.arc, "Graphite: the region is solid arc");
  assert.equal(g.outside[3], 0, "Graphite: outside the region the well shows through");
  assert.deepEqual(g.edge, g.want.outline, "Graphite: a lit in line");
  assert.deepEqual(g.playhead, g.want.playhead);
  assert.deepEqual(g.wave, g.want.ink, "Graphite: an ink waveform on the region");
  const s = await draw("mazika");
  assert.deepEqual(s.inside, s.want.tint, "Sticker Deck: the region is the accent tint");
  assert.deepEqual(s.wave, s.want.arc, "Sticker Deck: the waveform in the arc colour");
  const p = await draw("pip");
  assert.deepEqual(p.wave, p.want.arc, "Pip: the waveform in Lilac");
  assert.deepEqual(p.want.arc.slice(0, 3), [0x6a, 0x3d, 0xb8]);
});

btest("the Look menu: skins, a temperature only for Graphite, kept under the app's key, Escape returns focus", async () => {
  const r = await page.evaluate(async () => {
    localStorage.clear();
    auiAppearance.apply({ theme: "graphite", mode: "system", tint: "neutral", contrast: "system" });
    const button = document.getElementById("look");
    const changes = [];
    const look = auiControls.mountLook(button, { key: "test.look", onChange: (s) => changes.push(s) });
    const words = (el) => el.textContent.replace(/[\u2068\u2069]/g, "");
    const out = { label: words(button), popup: button.getAttribute("aria-haspopup") };
    button.click();
    const menu = document.querySelector(".aui-menu[data-open]");
    out.open = !!menu && button.getAttribute("aria-expanded") === "true";
    out.heads = [...menu.querySelectorAll(".aui-menu__head")].map((h) => h.textContent);
    out.focused = document.activeElement.textContent;
    menu.querySelector('[data-look="theme"][data-value="pip"]').click();
    await new Promise((r) => setTimeout(r, 0));
    out.theme = document.documentElement.dataset.theme;
    out.stored = JSON.parse(localStorage.getItem("test.look"));
    out.after = { label: words(button), heads: [...menu.querySelectorAll(".aui-menu__head")].map((h) => h.textContent), focused: document.activeElement.textContent };
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    out.down = document.activeElement.textContent;
    document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    out.closed = !("open" in menu.dataset) && document.activeElement === button;
    auiAppearance.apply({ theme: "mazika" });
    await new Promise((r) => setTimeout(r, 0));
    out.followed = words(button);
    out.changes = changes.length;
    look.destroy();
    return out;
  });
  assert.equal(r.label, "Look: Graphite");
  assert.equal(r.popup, "menu");
  assert.equal(r.open, true);
  assert.deepEqual(r.heads, ["Skin", "Colour mode", "Temperature", "Contrast"]);
  assert.equal(r.focused, "Graphite", "focus starts on the chosen skin");
  assert.equal(r.theme, "pip");
  assert.deepEqual(r.stored, { theme: "pip" });
  assert.deepEqual(r.after, { label: "Look: Pip", heads: ["Skin", "Colour mode", "Contrast"], focused: "Pip" });
  assert.equal(r.down, "Auto", "the arrow moves on to the next group");
  assert.equal(r.closed, true);
  assert.equal(r.followed, "Look: Sticker Deck", "a change made elsewhere relabels the button");
  assert.equal(r.changes, 1);
});

btest("watch: one call for several changes in a task, none after it stops", async () => {
  const calls = await page.evaluate(async () => {
    let n = 0;
    const stop = auiAppearance.watch(() => n++);
    auiAppearance.apply({ theme: "graphite", mode: "dark", tint: "warm" });
    await new Promise((r) => setTimeout(r, 0));
    const first = n;
    stop();
    auiAppearance.apply({ mode: "light" });
    await new Promise((r) => setTimeout(r, 0));
    return [first, n];
  });
  assert.deepEqual(calls, [1, 1]);
});

btest("right to left: Arabic words, a menu under the button's start, a knob's arrows swapped, parts on the start side", async () => {
  const r = await page.evaluate(async () => {
    localStorage.clear();
    const root = document.documentElement;
    auiAppearance.apply({ theme: "mazika", mode: "light" });
    const l10n = auiI18n.createL10n({ locale: "ar" });
    auiI18n.applyLocale(l10n);
    const box = document.getElementById("box");
    box.replaceChildren();
    const button = document.getElementById("look");
    button.style.cssText = "display: block; margin-inline-start: auto";
    const look = auiControls.mountLook(button, { key: "test.rtl", l10n });
    button.click();
    const menu = document.querySelector(".aui-menu[data-open]");
    const b = button.getBoundingClientRect();
    const m = menu.getBoundingClientRect();
    const out = { lang: root.lang, dir: root.dir, label: button.textContent.replace(/[\u2068\u2069]/g, ""), head: menu.querySelector(".aui-menu__head").textContent, aligned: Math.round(m.left) === Math.round(Math.max(8, b.left)) };
    look.destroy();
    button.style.cssText = "";
    const k = auiControls.knob({ name: "Res", min: 0, max: 10, step: 1, value: 5, l10n });
    box.append(k);
    k.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    out.right = k.auiKnob.value;
    k.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    k.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    out.left = k.auiKnob.value;
    k.auiKnob.disable("أحادي فقط");
    out.reason = k.getAttribute("aria-valuetext").replace(/[\u2068\u2069]/g, "");
    const pad = document.createElement("button");
    pad.className = "aui-pad"; pad.dataset.track = "1"; pad.style.width = "120px";
    box.append(pad);
    const edge = getComputedStyle(pad, "::before");
    out.padEdge = [edge.right, edge.left];
    auiI18n.applyLocale(auiI18n.createL10n({ locale: "en" }));
    return out;
  });
  assert.equal(r.lang, "ar");
  assert.equal(r.dir, "rtl");
  assert.equal(r.label, "المظهر: Sticker Deck");
  assert.equal(r.head, "السمة");
  assert.equal(r.aligned, true, "a button at the end of the line (the left in Arabic) opens its menu towards the start");
  assert.equal(r.right, 4, "the right arrow lowers a knob in a right-to-left page");
  assert.equal(r.left, 6);
  assert.equal(r.reason, "6، أحادي فقط", "the reason joins the value with an Arabic comma");
  assert.equal(r.padEdge[0], "0px", "a pad's identity edge sits on its start side, the right");
});

btest("drawWave regions: each part in its track's colour, a flag on a cue, an open part not filled, the choice as lines", async () => {
  const draw = (theme, regions, region) =>
    page.evaluate(([theme, regions, region]) => {
      auiAppearance.apply({ theme, mode: "light" });
      const box = document.getElementById("box");
      box.replaceChildren();
      const c = document.createElement("canvas");
      c.className = "aui-wave";
      c.style.width = "400px";
      box.append(c);
      const peaks = Array.from({ length: 400 }, () => 0.2);
      auiControls.drawWave(c, { min: peaks.map((p) => -p), max: peaks, regions, region, normalise: false });
      const g = c.getContext("2d");
      const px = (x, y) => [...g.getImageData(x, y, 1, 1).data];
      const cs = getComputedStyle(document.documentElement);
      const rgb = (n) => {
        const h = cs.getPropertyValue(`--aui-${n}`).trim();
        return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(255);
      };
      const want = Object.fromEntries(["trk-1", "trk-2", "trk-3", "trk-1-tint", "trk-1-line", "on-track", "outline", "text-1", "text-2"].map((n) => [n, rgb(n)]));
      return { one: px(60, 60), oneWave: px(60, 36), cueLine: px(100, 60), two: px(160, 60), openTop: px(260, 1), openBody: px(260, 60), openWave: px(260, 36), rest: px(360, 36), inLine: px(20, 60), bar: px(60, 68), inside: px(60, 60), want };
    }, [theme, regions, region ?? null]);
  const regions = [
    { from: 0, to: 0.25, track: 1, label: "1" },
    { from: 0.25, to: 0.5, track: 2, label: "2 Drop", cue: true },
    { from: 0.5, to: 0.75, track: 3, label: "3", open: true },
  ];
  const g = await draw("graphite", regions);
  assert.deepEqual(g.one, g.want["trk-1"], "Graphite: a solid block in the track's colour");
  assert.deepEqual(g.oneWave, g.want["on-track"], "Graphite: an ink waveform on it");
  assert.deepEqual(g.two, g.want["trk-2"]);
  assert.deepEqual(g.cueLine, g.want["on-track"], "a cue has a line at its start");
  assert.deepEqual(g.openTop, g.want["trk-3"], "an open part has a strip along the top");
  assert.equal(g.openBody[3], 0, "an open part is not filled");
  assert.deepEqual(g.openWave, g.want["text-1"], "its waveform is in the main ink");
  assert.deepEqual(g.rest, g.want["text-2"], "what is not cut stays quiet");
  const chosen = await draw("graphite", regions, [0.05, 0.2]);
  assert.deepEqual(chosen.inLine, chosen.want.outline, "the chosen part is a line at each end");
  assert.deepEqual(chosen.bar, chosen.want.outline, "and a bar along the bottom");
  assert.deepEqual(chosen.inside, chosen.want["trk-1"], "and hides no colour");
  const s = await draw("mazika", regions);
  assert.deepEqual(s.one, s.want["trk-1-tint"], "Sticker Deck: the track's tint");
  assert.deepEqual(s.oneWave, s.want["trk-1-line"], "Sticker Deck: the waveform in the track's line colour");
});

btest("drawWave grips: one at each end, one where parts touch, none on an open end, and a line where one is held", async () => {
  const draw = (extra) =>
    page.evaluate((extra) => {
      auiAppearance.apply({ theme: "graphite", mode: "light" });
      const box = document.getElementById("box");
      box.replaceChildren();
      const c = document.createElement("canvas");
      c.className = "aui-wave";
      c.style.width = "400px";
      box.append(c);
      auiControls.drawWave(c, { regions: [{ from: 0.1, to: 0.25, track: 1 }, { from: 0.25, to: 0.5, track: 2 }, { from: 0.5, to: 0.75, track: 3, open: true }], ...extra });
      const g = c.getContext("2d");
      const h = getComputedStyle(document.documentElement).getPropertyValue("--aui-outline").trim();
      const ink = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join();
      // A grip has an ink line down its middle, near the foot of the well.
      const inked = (x, y) => [...g.getImageData(x - 1, y, 3, 1).data].some((_, i, all) => i % 4 === 0 && all.slice(i, i + 3).join() === ink);
      const w = c.clientWidth;
      const at = (f) => inked(Math.round(f * w), c.clientHeight - 12);
      if (extra.regions && (at(6 / w) || at(1 - 6 / w))) return "a grip on an end out of sight";
      return { grips: [0.1, 0.25, 0.5, 0.75].map(at), line: inked(Math.round(0.25 * w), 24) };
    }, extra);
  assert.deepEqual(await draw({}), { grips: [false, false, false, false], line: false }, "none unless asked for");
  assert.deepEqual(await draw({ grips: true }), { grips: [true, true, true, false], line: false });
  assert.deepEqual(await draw({ grips: true, held: 0.25 }), { grips: [true, true, true, false], line: true });
  const zoomed = [{ from: -0.4, to: 0.1, track: 1 }, { from: 0.5, to: 1.6, track: 2 }];
  assert.deepEqual(await draw({ grips: true, regions: zoomed }), { grips: [true, false, true, false], line: false });
});

btest("a main button that is off gives up its fill, so its dashed line shows", async () => {
  const r = await page.evaluate(() => {
    const box = document.getElementById("box");
    box.innerHTML = `<button class="aui-btn">a</button><button class="aui-btn" data-variant="primary" disabled>b</button><button class="aui-btn" data-variant="primary" aria-disabled="true">c</button><button class="aui-btn" data-variant="primary">d</button>`;
    return [...box.children].map((b) => getComputedStyle(b)).map((c) => [c.backgroundColor, c.borderTopStyle]);
  });
  assert.deepEqual(r[1], [r[0][0], "dashed"]);
  assert.deepEqual(r[2], r[1]);
  assert.notEqual(r[3][0], r[0][0]);
});

btest("pickTrack: eight named colours, arrow keys, Enter picks, Escape gives focus back, its keys stay its own", async () => {
  const r = await page.evaluate(async () => {
    const box = document.getElementById("box");
    box.innerHTML = `<button class="aui-swatch" data-track="2" id="sw">2</button>`;
    const b = document.getElementById("sw");
    const picked = [];
    const leaked = [];
    const listen = (e) => leaked.push(e.key);
    document.addEventListener("keydown", listen);
    const open = () => auiControls.pickTrack(b, { track: 2, onPick: (t) => picked.push(t) });
    const key = (k) => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
    open();
    const all = [...document.querySelectorAll(".aui-swatches .aui-swatch")];
    const out = { names: all.map((x) => x.getAttribute("aria-label")), checked: all.filter((x) => x.getAttribute("aria-checked") === "true").map((x) => x.textContent), first: document.activeElement.textContent };
    key("ArrowRight");
    key("ArrowDown");
    key(" ");
    out.at = document.activeElement.textContent;
    document.activeElement.click();
    out.closed = !document.querySelector(".aui-swatches") && document.activeElement === b && b.getAttribute("aria-expanded") === "false";
    open();
    key("Escape");
    out.escaped = !document.querySelector(".aui-swatches") && document.activeElement === b;
    document.removeEventListener("keydown", listen);
    return { ...out, picked, leaked };
  });
  assert.deepEqual(r.names, ["Orange", "Blue", "Yellow", "Purple", "Green", "Pink", "Lime", "Brown"]);
  assert.deepEqual(r.checked, ["2"]);
  assert.equal(r.first, "2");
  assert.equal(r.at, "7");
  assert.equal(r.closed, true);
  assert.equal(r.escaped, true);
  assert.deepEqual(r.picked, [7]);
  assert.deepEqual(r.leaked, [], "a page that listens for Space does not hear the menu's keys");
});
