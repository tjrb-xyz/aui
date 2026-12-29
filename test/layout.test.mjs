// SPDX-License-Identifier: MIT
// Layout of the parts that hold other things, in a real browser (the preinstalled Chromium through
// Playwright): a row with anything before its main part, in both directions; a row that wraps; the
// side list; the cover mosaic; the app bar's second row. Skipped, with the reason, where Playwright
// or its browser is missing.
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
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>${built["tokens.css"] + built["aui.css"] + built["icons.css"]}</style></head><body class="aui-app"><div id="box" style="width:600px"></div></body></html>`);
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
const put = (html, dir = "ltr") => page.evaluate(([h, d]) => { document.documentElement.dir = d; document.getElementById("box").innerHTML = h; }, [html, dir]);
const box = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });

const ROW = (lead) => `<div class="aui-list" role="list"><div class="aui-row" role="listitem" id="row">
  ${lead}<div class="aui-row__main" id="main"><div class="aui-row__title">Night drive</div><div class="aui-row__meta">loop</div></div>
  <div class="aui-row__end" id="end"><button class="aui-btn" data-size="small">Open</button></div></div></div>`;

for (const dir of ["ltr", "rtl"]) {
  btest(`a row's main part takes the room left, whatever sits before it (${dir})`, async () => {
    for (const lead of [
      "",
      `<button class="aui-btn" data-icon aria-label="Play">▶</button>`,
      `<button class="aui-btn" data-icon aria-label="Play">▶</button><span class="aui-row__num">12</span><span class="aui-cover" data-size="40" data-empty>♪</span>`,
      `<span class="aui-cover" data-size="48" data-empty>♪</span>`,
    ]) {
      await put(ROW(lead), dir);
      const [row, main, end] = [await box("#row"), await box("#main"), await box("#end")];
      // The end keeps to the inline end, with only the row's padding beyond it.
      if (dir === "ltr") assert.ok(row.right - end.right <= 10, `end at the right: ${JSON.stringify({ row, end, lead })}`);
      else assert.ok(end.x - row.x <= 10, `end at the left: ${JSON.stringify({ row, end, lead })}`);
      // The main part fills what the lead and the end leave, give or take the gaps.
      const leadWidth = await page.$$eval("#row > :not(.aui-row__main):not(.aui-row__end)", (els) => els.reduce((s, e) => s + e.getBoundingClientRect().width + 10, 0));
      assert.ok(Math.abs(row.w - 16 - leadWidth - 10 - end.w - main.w) <= 2, `main fills the row: ${JSON.stringify({ row: row.w, main: main.w, end: end.w, leadWidth, lead })}`);
    }
  });
}

btest("a row with data-wrap wraps its words and drops its end under a narrow main part", async () => {
  const long = "A long note that would end in an ellipsis on one line, but wraps instead because the row says so.";
  await put(`<div style="width:300px"><div class="aui-row" data-wrap id="row"><span class="aui-cover" data-size="48" data-empty>♪</span>
    <div class="aui-row__main" id="main"><div class="aui-row__title">A title</div><div class="aui-row__meta" id="meta">${long}</div></div>
    <div class="aui-row__end" id="end"><button class="aui-btn">Find on a service</button><button class="aui-btn">Open</button></div></div></div>`);
  const [meta, main, end] = [await box("#meta"), await box("#main"), await box("#end")];
  assert.ok(meta.h > 30, `the note wraps: ${meta.h}px`);
  assert.ok(end.y >= main.bottom - 1, `the end drops under: main bottom ${main.bottom}, end top ${end.y}`);
  // Without data-wrap the note stays on one line.
  await page.$eval("#row", (r) => r.removeAttribute("data-wrap"));
  assert.ok((await box("#meta")).h < 24);
});

btest("tiles are square covers in equal columns, and the picked one keeps its size", async () => {
  const tile = (id, attrs = "") => `<button class="aui-tile__open" id="${id}" role="radio" ${attrs}><span class="aui-cover" data-size="fill" id="${id}c" data-empty>♪</span><span class="aui-tile__name" id="${id}n">A name far too long to fit in the width of one tile</span></button>`;
  await put(`<div style="width:500px"><div class="aui-tiles" role="radiogroup">${tile("a", 'aria-checked="false"')}${tile("b", 'aria-checked="true"')}${tile("c", 'aria-checked="false"')}</div></div>`);
  const [a, b, ac, bc, bn] = [await box("#a"), await box("#b"), await box("#ac"), await box("#bc"), await box("#bn")];
  assert.ok(Math.abs(ac.w - ac.h) < 1, "a cover is square");
  assert.ok(Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1, "picking one moves nothing");
  assert.ok(Math.abs(ac.w - bc.w) < 1, "the picked cover is as large as the others");
  assert.ok(bn.right <= b.right, "a long name is cut, not spilled");
});

btest("the side list lines up names, second lines and counts, with or without a cover", async () => {
  await put(`<nav class="aui-nav" style="width:240px">
    <button class="aui-nav__item" id="a" aria-current="true"><span class="aui-cover" data-size="40" data-empty>♪</span><span class="aui-nav__name" id="an">Late night</span><span class="aui-nav__meta" id="am">12 tracks</span></button>
    <button class="aui-nav__item" id="b"><span class="aui-nav__name" id="bn">Friday digging with a very long name that ends in an ellipsis</span><span class="aui-nav__n" id="bc">48</span></button></nav>`);
  const [a, an, am, b, bn, bc] = await Promise.all(["#a", "#an", "#am", "#b", "#bn", "#bc"].map(box));
  assert.ok(am.y >= an.bottom - 1, "the second line sits under the name");
  assert.ok(an.x - a.x >= 40 + 8, "the name starts after the cover");
  assert.ok(bn.x - b.x < 16, "without a cover the name starts at the item's padding");
  assert.ok(b.right - bc.right <= 12 && bc.x >= bn.right, "the count keeps to the end, after the name");
  assert.ok(Math.abs(b.w - a.w) < 1, "every item is as wide as the list");
  const current = await page.$eval("#a", (e) => getComputedStyle(e).outlineStyle);
  assert.equal(current, "solid", "the open one has an outline, not only a tint");
});

btest("a mosaic shows four pictures two by two, and fewer as one", async () => {
  const img = `<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">`;
  await put(`<span class="aui-cover" data-size="104" data-mosaic id="m">${img.repeat(4)}</span>`);
  const four = await page.$$eval("#m img", (els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  assert.deepEqual(four, [51, 51, 51, 51]);
  await put(`<span class="aui-cover" data-size="104" data-mosaic id="m">${img.repeat(2)}</span>`);
  const two = await page.$$eval("#m img", (els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
  assert.deepEqual(two, [102, 0]);
});

btest("the app bar's second row starts under the tabs, and is the whole bar inside a host", async () => {
  const bar = (sub) => `<header class="aui-appbar" style="position:static;width:760px"><span class="aui-appbar__mark" id="mark">la7za</span>
    <nav class="aui-seg" role="tablist" id="tabs"><button class="aui-seg__option" role="tab" aria-selected="true">Library</button><button class="aui-seg__option" role="tab">Playlists</button></nav>
    <span class="aui-appbar__status aui-caption" id="status">12 sounds</span>
    <nav class="aui-seg aui-appbar__sub" role="tablist" data-size="small" id="sub" ${sub}><button class="aui-seg__option" role="tab" aria-selected="true">Samples</button></nav></header>`;
  await put(bar(""));
  const [tabs, sub, status] = [await box("#tabs"), await box("#sub"), await box("#status")];
  assert.ok(Math.abs(sub.x - tabs.x) < 1 && sub.y >= tabs.bottom, `under the tabs: ${JSON.stringify({ tabs, sub })}`);
  assert.ok(status.y < sub.y && status.x > tabs.right, "the status line stays on the first row, at the end");
  await page.setViewportSize({ width: 600, height: 600 });
  await put(bar("").replace("width:760px", "width:560px"));
  const narrow = await Promise.all(["#mark", "#tabs", "#status", "#sub"].map(box));
  await page.setViewportSize({ width: 800, height: 600 });
  for (let i = 1; i < narrow.length; i++) assert.ok(narrow[i].y >= narrow[i - 1].bottom - 1, `narrow: one under another (${i})`);
  await put(bar("hidden"));
  assert.equal(await page.$eval("header", (e) => getComputedStyle(e).display), "flex", "no second row: the bar as before");
  await put(bar(""));
  await page.evaluate(() => document.documentElement.setAttribute("data-embedded", ""));
  const shown = await page.$$eval("header > *", (els) => els.filter((e) => getComputedStyle(e).display !== "none").map((e) => e.id));
  await page.evaluate(() => document.documentElement.removeAttribute("data-embedded"));
  assert.deepEqual(shown, ["sub"]);
});

btest("a side list with data-flow=auto is a column, and a sideways row in a narrow window", async () => {
  const html = `<nav class="aui-nav" data-flow="auto" id="nav" style="width:100%"><button class="aui-nav__item" id="a"><span class="aui-nav__name">One</span></button><button class="aui-nav__item" id="b"><span class="aui-nav__name">Two</span></button></nav>`;
  await put(html);
  let [a, b] = [await box("#a"), await box("#b")];
  assert.ok(b.y >= a.bottom - 1 && Math.abs(a.x - b.x) < 1, "a column at 800px");
  await page.setViewportSize({ width: 600, height: 600 });
  await put(html);
  [a, b] = [await box("#a"), await box("#b")];
  await page.setViewportSize({ width: 800, height: 600 });
  assert.ok(Math.abs(a.y - b.y) < 1 && b.x > a.right - 1, "a row at 600px");
});

btest("a shortcut shows its own icon, solid while its tray is open; an unknown icon draws nothing", async () => {
  const one = (icon, open) => `<button class="aui-shortcut" aria-expanded="${open}"><span class="aui-icon" data-icon="${icon}" data-size="large" id="${icon}" aria-hidden="true"></span><span class="aui-shortcut__key" id="k-${icon}" aria-hidden="true">1</span><span class="aui-shortcut__label" id="l-${icon}">Suggest names</span></button>`;
  await put(`<div class="aui-shortcuts"><div class="aui-shortcuts__row" style="width:300px">${one("scissors", true)}${one("ear", false)}${one("nothing-like-it", false)}</div></div>`);
  const mask = (id) => page.$eval(`#${id}`, (e) => getComputedStyle(e).maskImage);
  const drawing = (id, on) => page.$eval(`#${id}`, (e, v) => getComputedStyle(e).getPropertyValue(v), on ? "--aui-icon-on" : "--aui-icon");
  const same = async (id, on) => assert.equal(decodeURIComponent(await mask(id)), decodeURIComponent(await drawing(id, on)));
  await same("scissors", true);
  await same("ear", false);
  assert.match(await mask("nothing-like-it"), /^linear-gradient/);
  const [icon, key, label] = [await box("#ear"), await box("#k-ear"), await box("#l-ear")];
  assert.deepEqual([icon.w, icon.h], [24, 24]);
  assert.ok(key.x >= icon.right && label.y >= icon.bottom - 1 && label.h < 24, JSON.stringify({ icon, key, label }));
});

btest("words in the other direction keep to their part's side", async () => {
  await put(`<div class="aui-shortcuts"><div class="aui-shortcuts__row" style="width:300px"><button class="aui-shortcut" id="s"><span class="aui-icon" data-icon="ear" data-size="large" aria-hidden="true"></span><span class="aui-shortcut__label">Crush</span></button></div></div>
    <div class="aui-row"><div class="aui-row__main"><div class="aui-row__title">Night drive</div></div></div>`, "rtl");
  const gaps = await page.$$eval(".aui-shortcut__label, .aui-row__title", (els) => els.map((e) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(e.getBoundingClientRect().right - r.getBoundingClientRect().right); }));
  assert.deepEqual(gaps, [0, 0]);
});

for (const dir of ["ltr", "rtl"]) {
  btest(`the app bar's mark lines the app's own name up with the brand (${dir})`, async () => {
    await put(`<header class="aui-appbar"><div class="aui-appbar__mark" id="m"><h1 class="aui-appbar__name" id="n">la7za</h1> <a class="aui-brand" id="b" href="https://tjrb.xyz"><span class="aui-brand__mark" aria-hidden="true"></span><span class="aui-brand__name">tjrb.xyz</span></a></div></header>`, dir);
    const [n, b] = [await box("#n"), await box("#b")];
    assert.equal(dir === "ltr" ? b.x - n.right : n.x - b.right, 12);
    assert.ok(Math.abs(n.y + n.h / 2 - (b.y + b.h / 2)) <= 0.5, `${n.y + n.h / 2} and ${b.y + b.h / 2}`);
  });
}
