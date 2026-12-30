// SPDX-License-Identifier: MIT
// The shell's page: a place in the app bar for each view of the apps a person connected, the daemons in the top bar,
// and each open view in a frame of its own. An app's page is another program's: it gets the look, its own app's token
// when audio-shell runs that app, and nothing else.

import { where } from "./where.mjs";

const LOOK = globalThis.shellLook;
const TOKEN = "audio-shell.token.v1";
const SILENT_MS = 6000;
const ASK_MS = 10000;
const $ = (id) => document.getElementById(id);
const { auiAppearance, auiControls, auiI18n, shellDock } = globalThis;

const words = await (await fetch("en.ftl")).text();
const l10n = auiI18n.createL10n({ locale: "en", resources: { en: [words] }, onError: (e) => console.error(e.sentence, e.cause ?? "") });
auiI18n.applyLocale(l10n);
l10n.translate(document);
const { t } = l10n;

auiControls.mountLook($("look"), { key: LOOK, l10n });

// The token comes in the address once, then stays in this browser and out of the address bar.
const given = new URLSearchParams(location.hash.slice(1)).get("token");
if (given) {
  localStorage.setItem(TOKEN, given);
  history.replaceState(null, "", location.pathname);
}

function problem(sentence) {
  $("problem").textContent = sentence ?? "";
  $("problem").hidden = !sentence;
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: { authorization: `Bearer ${localStorage.getItem(TOKEN) ?? ""}`, ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
    });
  } catch (e) {
    throw new Error(t("shell-unreachable"), { cause: e });
  }
  if (res.status === 401) throw new Error(t("shell-no-token"));
  if (res.status === 204) return null;
  const answer = await res.json();
  if (!res.ok) throw new Error(answer.error);
  return answer;
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...children);
  return node;
}

// ---------------------------------------------------------------------------------- open views

/** Loaded views by "app key/view". They stay loaded behind the others, so what plays goes on playing. */
const frames = new Map();
/** A daemon's views, and an app's setup, have no tab until one is opened. */
const opened = new Set();
/** What each app said last, so one that goes away for a moment keeps its place. */
const known = new Map();
let current = null;
let apps = [];
/** Apps on this computer that a person sent away: audio-shell runs one again when it is taken back. */
let unused = [];
/** What audio-shell came with or has installed, and how each stands. */
let packages = [];
/** audio-engine as the server minds it. */
let engine = null;
/** What this computer's sound was set to, and sadaf's install, as the server says. */
let sound = null;
/** The sound setup's step while it is in front: "start", "away", "source" or "install". */
let step = null;
/** Setups this page opened by itself: once each, so a person who leaves one is left alone. */
const offered = new Set();

const at = (a) => where(a.url, location.hostname);
const said = (a) => known.get(a.key);
const isDaemon = (a) => said(a)?.kind === "daemon";
const keyOf = (a, v) => `${a.key}/${v.id}`;
/** A view with a width stands beside something: in a daemon's menu, or by another app's view. */
const full = (a) => (said(a)?.views ?? []).filter((v) => v.width === null);
/** These open when asked for, and close again. */
const closes = (a, v) => isDaemon(a) || [said(a).setup?.view, said(a).setup?.devices].includes(v.id);
const tabs = () => apps.flatMap((app) => full(app).map((view) => ({ app, view, key: keyOf(app, view) }))).filter((x) => !closes(x.app, x.view) || opened.has(x.key));
const place = (a) => (at(a).server === null ? t("shell-here") : t("shell-on-server", { server: at(a).server }));

/** The look as an app takes it: aui's settings, with what follows the system settled here. */
function look() {
  const of = (name) => document.documentElement.getAttribute(`data-${name}`);
  const dark = matchMedia("(prefers-color-scheme: dark)").matches;
  const more = matchMedia("(prefers-contrast: more)").matches;
  return {
    type: "ui.tokens",
    theme: of("theme") ?? "graphite",
    mode: of("mode") ?? (dark ? "dark" : "light"),
    tint: of("tint") ?? "neutral",
    contrast: of("contrast") ?? (more ? "more" : "standard"),
  };
}

function sendLook(f) {
  if (f.ready) f.node.contentWindow?.postMessage(look(), f.origin);
}
auiAppearance.watch(() => frames.forEach(sendLook));

/** The server gives a token only for an app it runs, and only to a person on the same computer. */
function sendToken(f) {
  const token = apps.find((a) => a.key === f.app.key)?.token;
  if (token) f.node.contentWindow?.postMessage({ type: "app.token", token }, f.origin);
}

addEventListener("message", (e) => {
  const f = [...frames.values()].find((x) => x.node.contentWindow === e.source);
  if (!f || e.origin !== f.origin) return;
  // "app.ready" is the contract's; la7za's own came before it.
  if (e.data?.type === "app.ready" || e.data?.type === "la7za.ready") {
    f.ready = true;
    f.silent = false;
    clearTimeout(f.timer);
    sendLook(f);
    sendToken(f);
    if (current === f.key) problem(null);
  }
});

function openFrame(app, view, into) {
  const key = keyOf(app, view);
  const f = { key, app, origin: new URL(view.url).origin, ready: false, silent: false };
  const here = at(app).server === null;
  f.node = el("iframe", {
    src: view.url,
    title: `${app.name}: ${view.name}`,
    // Everything an app's page needs but moving the shell's own window to another address.
    sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox",
    // Only an app on this computer may ask for the microphone and MIDI. The browser still asks the person.
    allow: `autoplay; fullscreen; clipboard-write${here ? "; microphone; midi" : ""}`,
  });
  // A browser doesn't say that a page refused to be framed, so silence is the only sign.
  f.timer = setTimeout(() => {
    f.silent = true;
    if (current === key) show(key);
    if (openMenu?.app?.key === app.key) drawMenu(openMenu);
  }, SILENT_MS);
  frames.set(key, f);
  into.append(f.node);
}

function closeFrame(key) {
  const f = frames.get(key);
  clearTimeout(f?.timer);
  f?.node.remove();
  frames.delete(key);
  opened.delete(key);
  if (current === key) current = null;
}

const silent = (f) => t("shell-silent", { app: f.app.name, origin: location.origin });

/** Where a person goes by themselves: that leaves the sound setup. */
function go(key) {
  step = null;
  show(key);
}

function show(key) {
  const tab = tabs().find((x) => x.key === key);
  current = tab ? key : null;
  const away = tab && !at(tab.app).reach ? t("shell-only-there", { app: tab.app.name, server: at(tab.app).server }) : null;
  if (tab && !away && !frames.has(key)) openFrame(tab.app, tab.view, $("frames"));
  if (current !== null) step = null;
  $("home").hidden = current !== null || step !== null;
  $("sound").hidden = step === null;
  $("frames").hidden = current === null;
  for (const f of $("frames").children) f.hidden = f !== frames.get(key)?.node;
  for (const item of document.querySelectorAll("#tabs [data-key]")) {
    if (item.dataset.key === current) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  if (current === null && step === null) $("plus").setAttribute("aria-current", "page");
  else $("plus").removeAttribute("aria-current");
  const f = frames.get(current);
  problem(away ?? (f?.silent ? silent(f) : null));
}

// ------------------------------------------------------------------------------------- the app bar

const icon = (name) => el("span", { class: "aui-icon", "data-icon": name, "data-size": "small", "aria-hidden": "true" });
/** What stands for an app or a daemon, by what it provides. */
const DRAWING = { io: "speaker-high", engine: "waveform", stream: "radio", library: "books", session: "stack" };
const drawingOf = (provides) => provides.map((p) => DRAWING[p]).find(Boolean) ?? "puzzle-piece";
function drawing(of) {
  const node = icon(Array.isArray(of) ? drawingOf(of) : of);
  node.classList.add("s-dock__lead");
  return node;
}

function drawTabs() {
  const focused = document.activeElement?.dataset?.key;
  $("tabs").replaceChildren(
    ...tabs().map(({ app, view, key }) => {
      const { server } = at(app);
      const setup = said(app).setup?.view === view.id;
      const warns = (app.app?.status?.state === "warning" || waits(app)) && !closes(app, view);
      // Under a view named as its app is, the place alone: "la7za, On studio", never "la7za, la7za on studio".
      const under = view.name === app.name ? place(app) : server === null ? app.name : t("shell-on", { app: app.name, server });
      const item = el("button", { class: "aui-nav__item", type: "button", "data-key": key, onclick: () => go(key) },
        drawing(setup ? "sliders" : said(app).provides),
        el("span", { class: "aui-nav__name" }, view.name),
        // On this computer: the computer, with the words for who can't see it. Elsewhere: the server's name.
        el("span", { class: "aui-nav__meta" },
          ...(server === null ? [icon("desktop")] : []),
          under,
          ...(view.name !== app.name && server === null ? [el("span", { class: "s-only-read" }, `, ${t("shell-here")}`)] : []),
          ...(app.app ? [] : [` · ${t("shell-away")}`])),
        // The same place when the bar is folded: the words above are read out then, too.
        el("span", { class: "s-dock__place", "aria-hidden": "true" }, server === null ? icon("desktop") : server),
        ...(warns ? [el("span", { class: "aui-nav__n s-warn" }, icon("warning"), el("span", { class: "s-only-read" }, `, ${t("shell-state-warning")}`))] : []));
      item.title = `${view.name}\n${under}${view.name === app.name ? "" : ` · ${place(app)}`} · ${app.url.replace(/\/$/, "")}`;
      if (app.app?.status) item.title += `\n${app.app.status.text}`;
      if (!closes(app, view)) return el("div", { class: "s-tab" }, item);
      const close = el("button", { class: "aui-btn", "data-variant": "quiet", "data-size": "small", type: "button", "aria-label": t("shell-close-tab", { view: `${app.name}: ${view.name}` }), onclick: () => {
        closeFrame(key);
        drawTabs();
        show(current);
      } }, icon("x"));
      return el("div", { class: "s-tab" }, item, close);
    }),
  );
  if (focused) $("tabs").querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
}

// ---------------------------------------------------------------------------------- the daemons

/**
 * What stands in the top bar: { key, name, app, state, text, about, provides, panel, views }.
 * audio-engine, which the shell's own server minds; each daemon an app controls; and each app that is one.
 */
function daemonsNow() {
  const list = [];
  const here = engine && at({ url: location.origin });
  if (engine) {
    list.push({ key: "engine", name: "audio-engine", app: null, server: here.server, state: engine.status.state, text: engine.status.text,
      about: [here.server === null ? t("shell-here") : t("shell-on-server", { server: here.server }), engine.url?.replace("http://", ""), engine.version, engine.ours && t("shell-engine-ours")],
      provides: ["engine"], panel: null, views: [] });
  }
  for (const app of apps) {
    const s = said(app);
    if (!s) continue;
    const about = [place(app), app.url.replace(/\/$/, "")];
    const all = isDaemon(app)
      ? [{ id: "", name: app.name, status: app.app?.status, summary: s.summary, provides: s.provides, views: s.views.map((v) => v.id), about: [...about, s.version] }]
      // The engine connected by hand, too: once is enough.
      .filter(() => !(engine?.url && new URL(engine.url).origin === new URL(app.url).origin))
      : s.daemons.map((d) => ({ ...d, status: app.app?.daemons.find((x) => x.id === d.id)?.status, about: [t("shell-controlled-by", { app: app.name }), ...about] }));
    for (const d of all) {
      const views = s.views.filter((v) => d.views.includes(v.id));
      list.push({ key: `${app.key}#${d.id}`, name: d.name, app, server: at(app).server, state: app.app ? (d.status?.state ?? "ok") : "away",
        text: d.status?.text ?? d.summary ?? "", about: d.about, provides: d.provides,
        panel: views.find((v) => v.width !== null) ?? null, views: views.filter((v) => v.width === null) });
    }
  }
  return list;
}

/** One item in the top bar for each, by its key: what it is now, with { button, menu, text, panelBox, viewsBox }. */
const daemons = new Map();
let openMenu = null;

const stateWord = (state) => (state === "away" ? t("shell-away") : t(`shell-state-${state}`));

function drawDaemon(d) {
  const { name, state, server } = d;
  d.button.title = `${name}: ${(state === "away" ? d.app.problem : d.text) || stateWord(state)}`;
  d.button.replaceChildren(
    icon(drawingOf(d.provides)),
    server === null ? name : t("shell-on", { app: name, server }),
    // Fine is quiet. Anything else has a shape and a word.
    ...(state === "ok" ? [] : state === "warning" ? [icon("warning")] : [el("span", { class: "aui-tag", "data-kind": "dotted" }, stateWord(state))]),
    ...(state === "off" || state === "away" ? [] : [el("span", { class: "s-only-read" }, `, ${stateWord(state)}`)]),
  );
  if (d === openMenu) drawMenu(d);
}

function drawMenu(d) {
  const { app, panel } = d;
  const reach = !app || at(app).reach;
  const f = panel && frames.get(keyOf(app, panel));
  const say = d.state === "away" ? app.problem : !reach ? t("shell-only-there", { app: app.name, server: d.server }) : f?.silent ? silent(f) : null;
  d.textBox.replaceChildren(
    el("div", { class: "aui-menu__head" }, `${d.name}: ${stateWord(d.state)}`),
    ...(d.text === `${stateWord(d.state)}.` ? [] : [el("div", { class: "s-line" }, d.text)]),
    el("div", { class: "s-line aui-caption" }, d.about.filter(Boolean).join(" · ")),
    ...(say ? [el("div", { class: "s-line", role: "status" }, say)] : []),
  );
  if (panel && reach && app.app && !f) openFrame(app, panel, d.panelBox);
  d.viewsBox.replaceChildren(
    ...d.views.map((v) => el("button", { class: "aui-btn", type: "button", onclick: () => {
      closeMenu();
      openView(app, v);
    } }, t("shell-open-view", { view: v.name }))),
  );
}

function openView(app, v) {
  opened.add(keyOf(app, v));
  drawTabs();
  go(keyOf(app, v));
}

function openDaemon(d) {
  closeMenu();
  openMenu = d;
  if (d.textBox) drawMenu(d); // the settings have nothing to draw again
  d.menu.dataset.open = "";
  d.button.setAttribute("aria-expanded", "true");
  const r = d.button.getBoundingClientRect();
  d.menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - d.menu.offsetWidth - 8))}px`;
  d.menu.style.top = `${r.bottom + 4}px`;
}

function closeMenu(refocus) {
  if (!openMenu) return;
  delete openMenu.menu.dataset.open;
  openMenu.button.setAttribute("aria-expanded", "false");
  if (refocus) openMenu.button.focus();
  openMenu = null;
}
addEventListener("pointerdown", (e) => {
  if (openMenu && !openMenu.menu.contains(e.target) && !openMenu.button.contains(e.target)) closeMenu();
}, true);
addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeMenu(true);
});
// A click in an app's own page never reaches this one. This page losing the focus to it does.
addEventListener("blur", () => setTimeout(() => {
  if (openMenu && document.activeElement?.tagName === "IFRAME" && !openMenu.menu.contains(document.activeElement)) closeMenu();
}));
addEventListener("resize", () => closeMenu());
$("daemons").addEventListener("keydown", (e) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  const all = [...$("daemons").children];
  const now = all.indexOf(document.activeElement);
  if (!step || now < 0) return;
  e.preventDefault();
  const next = all[(now + step + all.length) % all.length];
  next.focus();
  if (openMenu) next.click();
});

function drawDaemons() {
  const list = daemonsNow();
  for (const [key, d] of daemons) {
    if (list.some((x) => x.key === key)) continue;
    if (d === openMenu) closeMenu();
    d.button.remove();
    d.menu.remove();
    daemons.delete(key);
  }
  for (const now of list) {
    let d = daemons.get(now.key);
    if (!d) {
      const id = `daemon-${daemons.size}-${Date.now()}`;
      d = { textBox: el("div"), panelBox: el("div"), viewsBox: el("div", { class: "aui-toolbar" }) };
      d.menu = el("div", { class: "aui-menu s-popover", id, role: "dialog", "aria-label": now.name }, d.textBox, d.panelBox, d.viewsBox);
      d.button = el("button", { class: "aui-btn", "data-variant": "quiet", type: "button", "aria-haspopup": "dialog", "aria-expanded": "false", "aria-controls": id,
        onclick: () => (d === openMenu ? closeMenu() : openDaemon(d)),
        // With one open, moving along the bar opens the next, as in a system's own bar.
        onpointerenter: (e) => e.pointerType === "mouse" && openMenu && d !== openMenu && openDaemon(d) });
      daemons.set(now.key, d);
      $("daemons").append(d.button);
      document.body.append(d.menu);
    }
    drawDaemon(Object.assign(d, now));
  }
}

// --------------------------------------------------------------------------------- the settings

const settings = { button: $("settings"), menu: $("settings-menu") };
settings.button.addEventListener("click", () => (openMenu === settings ? closeMenu() : openDaemon(settings)));

function drawDock() {
  const { side, folded } = shellDock.now();
  for (const o of $("dock-side").children) {
    o.setAttribute("aria-checked", String(o.dataset.side === side));
    o.tabIndex = o.dataset.side === side ? 0 : -1;
  }
  $("dock-folded").checked = folded;
  const say = t(folded ? "shell-dock-unfold" : "shell-dock-fold");
  $("fold").title = say;
  $("fold").setAttribute("aria-label", say);
}
function setDock(change) {
  try {
    shellDock.set(change);
  } catch (e) {
    problem(t("shell-dock-not-kept"));
    console.error(e);
  }
  drawDock();
}
$("dock-side").addEventListener("click", (e) => {
  const side = e.target.closest("[data-side]")?.dataset.side;
  if (side) setDock({ side });
});
$("dock-side").addEventListener("keydown", (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!step) return;
  e.preventDefault();
  const all = [...$("dock-side").children];
  const next = all[(all.indexOf(document.activeElement) + step + all.length) % all.length];
  setDock({ side: next.dataset.side });
  next.focus();
});
$("dock-folded").addEventListener("change", (e) => setDock({ folded: e.target.checked }));
$("fold").addEventListener("click", () => setDock({ folded: !shellDock.now().folded }));
shellDock.narrow.addEventListener("change", drawDock);
drawDock();

// ------------------------------------------------------------------------------- the sound setup

const here = () => at({ url: location.origin }).server === null;
/** dsper: the app for this computer's inputs and outputs, which has a setup of its own. */
const setsSound = (a) => !!said(a)?.setup && said(a).provides.includes("io");
const dsper = () => apps.find((a) => a.place === "this-computer" && setsSound(a));
/** An app's setup waits for a person. dsper's does only once sadaf was chosen. */
const waits = (a) => !!a.app?.setup?.needed && (a !== dsper() || sound.choice === "sadaf");
const DSPER = "xyz.tjrb.dsper";
/** The wizard is installing dsper: until it runs, that step stays. */
let getting = false;
/** dsper's package while audio-shell carries it and it isn't on this computer yet. */
const toInstall = () => packages.find((p) => p.id === DSPER && p.carried && (getting || p.state !== "installed"));
const sadafHere = () => dsper()?.app?.daemons.some((d) => d.id === "sadaf" && d.status?.state === "ok");
const viewOf = (app, id) => said(app).views.find((v) => v.id === id);

function goTo(next) {
  current = null;
  step = next;
  drawSound();
  show(null);
  $("sound-title").focus();
}

/** Runs what a button does: one press at a time, and a refusal is said. */
const press = (f) => async (e) => {
  const button = e.currentTarget;
  button.disabled = true;
  try {
    await f();
  } catch (err) {
    problem(err.message);
  } finally {
    button.disabled = false;
  }
};

async function choose(choice) {
  await call("PUT", "api/v1/sound", { choice });
  sound.choice = choice;
  drawn = null;
  drawTabs();
  drawSettings();
}

/** dsper's own setup for the inputs and outputs, or where it picks its device. */
function openSetup() {
  const app = dsper();
  if (!app?.app) return goTo("away");
  const { view, devices } = said(app).setup;
  const id = sound.choice === "sadaf" ? view : devices;
  offered.add(app.key);
  openView(app, viewOf(app, id) ?? full(app)[0]);
}

const pressed = (words, onclick, more) => el("button", { class: "aui-btn", type: "button", onclick, ...more }, words);
const option = (drawn, title, about, button) =>
  el("div", { class: "aui-row", role: "listitem", "data-wrap": true }, icon(drawn),
    el("div", { class: "aui-row__main" }, el("div", { class: "aui-row__title" }, title), el("div", { class: "aui-row__meta" }, about)),
    el("div", { class: "aui-row__end" }, button));
const options = (...rows) => el("div", { class: "aui-list", role: "list" }, ...rows);

const INSTALL_STEPS = ["starting", "asking", "copying", "restarting", "reading"];

async function install() {
  // A tab opened after an answer would be blocked, so it opens now and goes to audio-engine's page after.
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  try {
    sound.install = (await call("POST", "api/v1/sound/sadaf")).install;
    if (sound.install.link && tab) tab.location.href = sound.install.link;
    else tab?.close();
  } catch (e) {
    tab?.close();
    throw e;
  }
  problem(null);
  drawSound();
  watchInstall();
}

let watching = false;
/** Follows the install closely, until it ends. */
async function watchInstall() {
  if (watching) return;
  watching = true;
  while (["asking", "installing"].includes(sound.install.stage)) {
    await new Promise((r) => setTimeout(r, 700));
    await lookAgain();
  }
  watching = false;
}

const STEPS = {
  start: () => ({
    title: t("shell-sound-title"),
    lead: t("shell-sound-lead"),
    body: [options(
      option("desktop", t("shell-sound-current"), t("shell-sound-current-about"),
        pressed(t("shell-sound-current-button"), press(async () => {
          await choose("current");
          go(null);
        }))),
      option("equalizer", t("shell-sound-dsper"), t("shell-sound-dsper-about"),
        pressed(t("shell-sound-dsper-button"), press(async () => {
          await refresh(); // whether sadaf is there already, as of now
          goTo(dsper()?.app ? "source" : "away");
        }))))],
    foot: [pressed(t("shell-sound-later"), () => go(null), { "data-variant": "quiet" })],
  }),
  away: () => (toInstall() ? {
    title: t("shell-sound-get-title"),
    lead: t("shell-sound-get-lead"),
    body: [options(...[DSPER, ...toInstall().with].map((id) => packages.find((p) => p.id === id)).filter(Boolean).map((p) =>
      option(p.kind === "driver" ? "stack" : "equalizer", p.name, p.problem ?? p.summary ?? "", el("span", { class: "aui-tag", "data-kind": packageTag[p.state][1] }, t(getting && p.id === DSPER && p.state === "installed" ? "shell-starting" : packageTag[p.state][0])))))],
    foot: [back("start"), pressed(t(toInstall().state === "failed" ? "shell-try-again" : "shell-sound-get-button"), press(async () => {
      getting = true;
      drawSound();
      try {
        await change("POST", toInstall());
      } finally {
        getting = false;
        drawSound();
      }
      if (step === "away" && dsper()?.app) goTo("source");
    }), { "data-variant": "primary", disabled: getting })],
  } : {
    title: t("shell-sound-away-title"),
    lead: t("shell-sound-away-lead"),
    body: [el("p", { class: "aui-caption" }, t("shell-sound-away-at", { address: dsper()?.url ?? sound.dsper }))],
    foot: [back("start"), pressed(t("shell-sound-look"), press(async () => {
      if (!dsper()) await call("POST", "api/v1/apps", { url: sound.dsper });
      await refresh();
      if (step === "away" && dsper()?.app) goTo("source");
      else if (step === "away") throw new Error(dsper()?.problem ?? t("shell-sound-away-lead"));
      problem(null);
    }), { "data-variant": "primary" })],
  }),
  source: () => ({
    title: t("shell-sound-source-title"),
    lead: t("shell-sound-source-lead"),
    body: [options(
      sadafHere()
        ? option("stack", t("shell-sound-sadaf"), t("shell-sound-sadaf-here"), pressed(t("shell-sound-sadaf-use"), press(async () => {
          await choose("sadaf");
          openSetup();
        })))
        : option("stack", t("shell-sound-sadaf"), t("shell-sound-sadaf-about"), pressed(t("shell-sound-sadaf-button"), () => goTo("install"))),
      option("headphones", t("shell-sound-device"), t("shell-sound-device-about"), pressed(t("shell-sound-device-button"), press(async () => {
        await choose("device");
        openSetup();
      }))))],
    foot: [back("start")],
  }),
  install: () => {
    const { stage, words, link, step: at, problem: why } = sound.install;
    const title = t("shell-sound-install-title");
    if (!here()) return { title, lead: t("shell-sound-install-there", { server: where(location.origin, location.hostname).server }), body: [], foot: [back("source")] };
    const lead = t("shell-sound-install-lead");
    const cancel = pressed(t("shell-sound-cancel"), press(async () => {
      await call("DELETE", "api/v1/sound/sadaf");
      await refresh();
    }), { "data-variant": "quiet" });
    if (stage === "asking") {
      return { title, lead, body: [
        el("p", { role: "status" }, t("shell-sound-asking")),
        el("p", { class: "s-words" }, words.join(" ")),
      ], foot: [cancel, ...(link ? [el("a", { class: "aui-btn", "data-variant": "primary", href: link, target: "_blank", rel: "noopener" }, t("shell-sound-open-page"))] : [])] };
    }
    if (stage === "installing") {
      const now = Math.max(0, INSTALL_STEPS.indexOf(at));
      return { title, lead, body: [el("ol", { class: "aui-list s-steps" }, ...INSTALL_STEPS.map((s, i) =>
        el("li", { class: "aui-row", "aria-current": i === now ? "step" : undefined },
          el("span", { class: "aui-row__num" }, String(i + 1)),
          el("div", { class: "aui-row__main" }, t(`shell-sound-step-${s}`)),
          ...(i > now ? [] : [el("span", { class: "aui-tag", "data-kind": i === now ? "fill" : "ok" }, t(i === now ? "shell-sound-step-now" : "shell-sound-step-done"))]))))],
      foot: now < 2 ? [cancel] : [] };
    }
    const ended = stage === "denied" ? t("shell-sound-denied") : stage === "cancelled" ? t("shell-sound-cancelled") : why;
    return { title, lead, body: ended ? [el("p", { role: "status" }, ended)] : [],
      foot: [back("source"), pressed(t(ended ? "shell-sound-install-retry" : "shell-sound-install-button"), press(install), { "data-variant": "primary" })] };
  },
};
const back = (to) => pressed(t("shell-sound-back"), () => goTo(to), { "data-variant": "quiet" });

function drawSound() {
  if (step === null) return;
  const { title, lead, body, foot } = STEPS[step]();
  $("sound-title").textContent = title;
  $("sound-lead").textContent = lead;
  $("sound-body").replaceChildren(...body);
  $("sound-foot").replaceChildren(...foot);
}

function drawSettings() {
  const { choice } = sound;
  $("sound-now").textContent = t(`shell-sound-now-${choice ?? "none"}`);
  $("sound-edit").hidden = !choice || choice === "current";
  $("sound-edit").textContent = t(choice === "device" ? "shell-sound-edit-device" : "shell-sound-edit");
}
$("sound-edit").addEventListener("click", () => {
  closeMenu();
  openSetup();
});
$("sound-again").addEventListener("click", () => {
  closeMenu();
  goTo("start");
});

/** An app whose setup waits for a person gets it opened, when nothing else is in front. */
function offerSetup() {
  if (current !== null || step !== null || document.activeElement === $("address")) return;
  // This computer's own sound comes first, once, and only for a person at this computer.
  if (!sound.choice && !offered.has("sound") && here()) {
    offered.add("sound");
    return goTo(["asking", "installing"].includes(sound.install.stage) ? "install" : "start");
  }
  for (const app of apps) {
    const setup = app.app?.setup;
    const view = waits(app) && !offered.has(app.key) && at(app).reach && app.app.views.find((v) => v.id === setup.view);
    if (!view) continue;
    offered.add(app.key);
    return openView(app, view);
  }
}

// ------------------------------------------------------------------------------------- the list

const rowButton = (word, of, onclick) => el("button", { class: "aui-btn", "data-size": "small", type: "button", "aria-label": `${t(word)}: ${of}`, onclick }, t(word));

function drawApps() {
  $("none").hidden = apps.length + unused.length > 0;
  $("apps").replaceChildren(
    ...apps.map((a) => {
      const about = [place(a), a.url.replace(/\/$/, ""), a.app?.version].filter(Boolean).join(" · ");
      return el("div", { class: "aui-row", role: "listitem", "data-wrap": true },
        el("div", { class: "aui-row__main" },
          el("div", { class: "aui-row__title" }, a.name),
          el("div", { class: "aui-row__meta" }, about),
          el("div", { class: "aui-row__meta" }, a.problem ?? (a.app.status?.state === "warning" ? a.app.status.text : a.app.summary) ?? "")),
        el("div", { class: "aui-row__end" },
          ...(a.private ? [] : [el("span", { class: "aui-tag", "data-kind": "hazard" }, t("shell-not-private"))]),
          ...(a.packaged ? [el("span", { class: "aui-tag" }, t(a.ours ? "shell-run-here" : "shell-installed"))] : []),
          a.app ? el("span", { class: "aui-tag", "data-kind": "ok" }, t("shell-ready")) : el("span", { class: "aui-tag", "data-kind": "dotted" }, t("shell-away")),
          rowButton(a.packaged ? "shell-stop" : "shell-remove", `${a.name}, ${place(a)}`, () => remove(a))));
    }),
    ...unused.map((a) =>
      el("div", { class: "aui-row", role: "listitem", "data-wrap": true },
        el("div", { class: "aui-row__main" },
          el("div", { class: "aui-row__title" }, a.name),
          el("div", { class: "aui-row__meta" }, t("shell-here")),
          el("div", { class: "aui-row__meta" }, a.summary ?? "")),
        el("div", { class: "aui-row__end" },
          el("span", { class: "aui-tag", "data-kind": "dotted" }, t("shell-not-in-use")),
          rowButton("shell-use", a.name, () => use(a))))),
  );
  $("status").textContent = apps.length ? t("shell-count", { ready: apps.filter((a) => a.app).length, all: apps.length }) : "";
}

const packageTag = { offered: ["shell-offered", "dotted"], installing: ["shell-installing", "dotted"], installed: ["shell-installed", "ok"], failed: ["shell-failed", "hazard"] };

function drawPackages() {
  $("packages-panel").hidden = packages.length === 0;
  const named = (ids) => ids.map((id) => packages.find((p) => p.id === id)?.name ?? id).join(", ");
  const going = packages.some((p) => p.state === "installing");
  $("packages").replaceChildren(
    ...packages.map((p) => {
      const has = p.with.filter((id) => !p.missing.includes(id));
      const more = [
        has.length ? t("shell-with", { names: named(has) }) : null,
        p.missing.length ? t("shell-without", { names: named(p.missing) }) : null,
        p.kind === "driver" && p.state === "installed" ? t("shell-driver-here") : null,
      ].filter(Boolean).join(" ");
      const [word, kind] = packageTag[p.state];
      const act = { offered: "shell-install", failed: "shell-try-again", installed: p.update ? "shell-update" : null }[p.state];
      const buttons = [
        ...(act && p.carried ? [rowButton(act, p.name, () => change("POST", p))] : []),
        ...(p.state === "installed" && p.carried ? [rowButton("shell-remove", p.name, () => change("DELETE", p))] : []),
      ];
      for (const b of buttons) b.disabled = going;
      return el("div", { class: "aui-row", role: "listitem", "data-wrap": true },
        el("div", { class: "aui-row__main" },
          el("div", { class: "aui-row__title" }, p.name),
          el("div", { class: "aui-row__meta" }, p.problem ?? [p.version, p.summary].filter(Boolean).join(" · ")),
          ...(more ? [el("div", { class: "aui-row__meta" }, more)] : [])),
        el("div", { class: "aui-row__end" }, el("span", { class: "aui-tag", "data-kind": kind }, t(word)), ...buttons));
    }),
  );
}

let drawn = null;
async function refresh() {
  const got = await call("GET", "api/v1/apps");
  // Nothing new: leave the page, and the focus in it, alone.
  if (JSON.stringify(got) === drawn) return;
  drawn = JSON.stringify(got);
  const before = sound?.install;
  ({ apps, unused, packages, engine, sound } = got);
  for (const a of apps) if (a.app) known.set(a.key, a.app);
  for (const key of [...frames.keys()]) if (!apps.some((a) => key.startsWith(`${a.key}/`))) closeFrame(key);
  drawTabs();
  drawDaemons();
  drawApps();
  drawPackages();
  drawSettings();
  // The install ended well in front of the person: dsper's wizard for the inputs and outputs is next.
  if (step === "install" && before?.stage !== "done" && sound.install.stage === "done") return openSetup();
  if (JSON.stringify(before) !== JSON.stringify(sound.install)) drawSound();
  if (step === "away") drawSound();
  show(current);
  offerSetup();
  if (["asking", "installing"].includes(sound.install.stage)) watchInstall();
}

async function remove(app) {
  try {
    await call("DELETE", `api/v1/apps/${encodeURIComponent(app.key)}`);
    known.delete(app.key);
    await refresh();
  } catch (e) {
    problem(e.message);
  }
}

async function use(app) {
  try {
    await call("POST", "api/v1/apps", { id: app.id });
    await refresh();
  } catch (e) {
    problem(e.message);
  }
}

/** Installs a package or takes it off this computer, and follows it until it is done. */
async function change(method, p) {
  try {
    await call(method, `api/v1/packages/${encodeURIComponent(p.id)}`);
    await refresh();
    // Until everything is in place, and a little longer for the app itself: audio-shell starts it within seconds.
    const going = () => packages.some((x) => x.state === "installing");
    const waits = () => method === "POST" && p.kind === "app" && !apps.some((a) => a.id === p.id && a.app);
    for (let i = 0; going() || (i < 40 && waits()); i++) {
      await new Promise((r) => setTimeout(r, 300));
      await refresh();
    }
  } catch (e) {
    problem(e.message);
  }
}

$("add").addEventListener("submit", async (e) => {
  e.preventDefault();
  const button = $("connect");
  button.disabled = true;
  button.textContent = t("shell-connecting");
  try {
    await call("POST", "api/v1/apps", { url: $("address").value });
    $("address").value = "";
    await refresh();
  } catch (err) {
    problem(err.message);
  } finally {
    button.disabled = false;
    button.textContent = t("shell-connect-button");
  }
});

async function lookAgain() {
  try {
    await refresh();
  } catch (e) {
    drawn = null; // what stands may be old: draw again at the next answer, which clears this too
    problem(e.message);
  }
}
$("plus").addEventListener("click", () => {
  go(null);
  $("address").focus();
  lookAgain();
});
await lookAgain();
// Each daemon's state, and which apps are there, while someone is looking.
(async function again() {
  await new Promise((r) => setTimeout(r, ASK_MS));
  if (!document.hidden) await lookAgain();
  again();
})();
