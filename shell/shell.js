// SPDX-License-Identifier: MIT
// The shell's page: the apps a person connected, their views in the rail, and each open view in a
// frame of its own. An app's page is another program's: it gets the look, and nothing else.

const LOOK = "audio-shell.appearance.v1";
const TOKEN = "audio-shell.token.v1";
const SILENT_MS = 6000;
const $ = (id) => document.getElementById(id);
const { auiAppearance, auiControls, auiI18n } = globalThis;

const words = await (await fetch("en.ftl")).text();
const l10n = auiI18n.createL10n({ locale: "en", resources: { en: [words] }, onError: (e) => console.error(e.sentence, e.cause ?? "") });
auiI18n.applyLocale(l10n);
l10n.translate(document);
const { t } = l10n;

auiAppearance.apply({ theme: "graphite", ...auiAppearance.load(LOOK) });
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

/** Open frames by "app/view". They stay loaded behind the others, so what plays goes on playing. */
const frames = new Map();
let current = null;
let apps = [];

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

addEventListener("message", (e) => {
  const f = [...frames.values()].find((x) => x.node.contentWindow === e.source);
  if (!f || e.origin !== f.origin) return;
  // "app.ready" is the contract's; la7za's own came before it.
  if (e.data?.type === "app.ready" || e.data?.type === "la7za.ready") {
    f.ready = true;
    f.silent = false;
    clearTimeout(f.timer);
    sendLook(f);
    if (current === f.key) problem(null);
  }
});

function openFrame(app, view) {
  const key = `${app.id}/${view.id}`;
  const f = { key, app, origin: new URL(view.url).origin, ready: false, silent: false };
  f.node = el("iframe", {
    src: view.url,
    title: `${app.name}: ${view.name}`,
    // Everything an app's page needs but moving the shell's own window to another address.
    sandbox: "allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox",
    // Only an app on this computer may ask for the microphone and MIDI. The browser still asks the person.
    allow: `autoplay; fullscreen; clipboard-write${app.place === "this-computer" ? "; microphone; midi" : ""}`,
  });
  // A browser doesn't say that a page refused to be framed, so silence is the only sign.
  f.timer = setTimeout(() => {
    f.silent = true;
    if (current === key) show(key);
  }, SILENT_MS);
  frames.set(key, f);
  $("frames").append(f.node);
}

function closeFrames(appId) {
  for (const [key, f] of frames) {
    if (f.app.id !== appId) continue;
    clearTimeout(f.timer);
    f.node.remove();
    frames.delete(key);
    if (current === key) current = null;
  }
}

function show(key) {
  current = key;
  if (key && !frames.has(key)) {
    const app = apps.find((a) => key.startsWith(`${a.id}/`));
    openFrame(app, app.app.views.find((v) => `${app.id}/${v.id}` === key));
  }
  $("home").hidden = key !== null;
  $("frames").hidden = key === null;
  for (const f of frames.values()) f.node.hidden = f.key !== key;
  for (const item of $("rail").children) {
    if (item.dataset.key === key) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  const f = frames.get(key);
  problem(f?.silent ? t("shell-silent", { app: f.app.name, origin: location.origin }) : null);
}

// ------------------------------------------------------------------------------------ the lists

function drawRail() {
  $("rail").replaceChildren(
    ...apps.flatMap((a) =>
      // A view with a width stands beside another app's view. It has no place of its own here.
      (a.app?.views ?? [])
        .filter((v) => v.width === null)
        .map((v) =>
          el("button", { class: "aui-nav__item", type: "button", "data-key": `${a.id}/${v.id}`, onclick: () => show(`${a.id}/${v.id}`) },
            el("span", { class: "aui-nav__name" }, v.name),
            ...(v.name === a.name ? [] : [el("span", { class: "aui-nav__meta" }, a.name)])),
        ),
    ),
  );
}

function drawApps() {
  $("none").hidden = apps.length > 0;
  $("apps").replaceChildren(
    ...apps.map((a) => {
      const about = [t(`shell-place-${a.place}`), a.url.replace(/\/$/, ""), a.app?.version].filter(Boolean).join(" · ");
      return el("div", { class: "aui-row", role: "listitem", "data-wrap": true },
        el("div", { class: "aui-row__main" },
          el("div", { class: "aui-row__title" }, a.name),
          el("div", { class: "aui-row__meta" }, about),
          el("div", { class: "aui-row__meta" }, a.problem ?? a.app.summary ?? "")),
        el("div", { class: "aui-row__end" },
          ...(a.private ? [] : [el("span", { class: "aui-tag", "data-kind": "hazard" }, t("shell-not-private"))]),
          ...(a.app && !a.app.views.length ? [el("span", { class: "aui-tag" }, t("shell-no-views"))] : []),
          a.app ? el("span", { class: "aui-tag", "data-kind": "ok" }, t("shell-ready")) : el("span", { class: "aui-tag", "data-kind": "dotted" }, t("shell-away")),
          el("button", { class: "aui-btn", "data-size": "small", type: "button", "aria-label": `${t("shell-remove")}: ${a.name}`, onclick: () => remove(a) }, t("shell-remove"))));
    }),
  );
  $("status").textContent = apps.length ? t("shell-count", { ready: apps.filter((a) => a.app).length, all: apps.length }) : "";
}

async function refresh() {
  apps = (await call("GET", "api/v1/apps")).apps;
  drawRail();
  drawApps();
  // An app that went away for a moment keeps its open window.
  show(current);
}

async function remove(app) {
  try {
    await call("DELETE", `api/v1/apps/${encodeURIComponent(app.id)}`);
    closeFrames(app.id);
    await refresh();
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
    problem(e.message);
  }
}
$("manage").addEventListener("click", () => {
  show(null);
  lookAgain();
});
await lookAgain();
