// SPDX-License-Identifier: MIT
// appearance: put a person's appearance settings on <html>, keep them, and take a host's theme.
//
// Framework-free. The build writes two files from this one: dist/appearance.mjs (an ES module)
// and dist/appearance.js (a plain script that defines globalThis.auiAppearance), so a page with
// no build step can use it too.
//
// Errors never vanish: every refusal reaches the app as a structured error
// { source, sentence, cause } through the onError callback.

export const PREFIX = "aui";

/** The settings and the values each may take. A value outside its list is refused. */
export const SETTINGS = Object.freeze({
  theme: ["graphite", "mazika", "pip"],
  mode: ["system", "light", "dark"],
  tint: ["neutral", "cool", "warm"],
  contrast: ["system", "standard", "more"],
  density: ["compact", "comfortable", "touch"],
  motion: ["system", "full", "reduced"],
});

/**
 * The skins, for a menu: id (the data-theme value), name, and whether the skin has a
 * temperature (data-tint). Graphite is the default. Pip is Sticker Deck with a Lilac accent.
 */
export const THEMES = Object.freeze([
  Object.freeze({ id: "graphite", name: "Graphite", tints: true }),
  Object.freeze({ id: "mazika", name: "Sticker Deck", tints: false }),
  Object.freeze({ id: "pip", name: "Pip", tints: false }),
]);

const NAME = /^--[a-z0-9]+(?:-[a-z0-9]+){0,8}$/;
const VALUE = /^[^;{}<>\\]{1,200}$/;
const MAX_TOKENS = 400;
const MAX_FONTS = 8;
const MAX_FONT_BYTES = 2 * 1024 * 1024;

function report(onError, sentence, cause) {
  if (onError) onError({ source: "aui.appearance", sentence, cause: cause === undefined ? undefined : String(cause) });
}

/**
 * Puts the settings on an element (default: <html>) as data-* attributes. A setting left out is
 * left as it is; "system" removes the attribute, so CSS follows the system.
 */
export function apply(settings, { root = globalThis.document?.documentElement, onError } = {}) {
  if (!root || !settings || typeof settings !== "object") return {};
  const applied = {};
  for (const [key, allowed] of Object.entries(SETTINGS)) {
    const value = settings[key];
    if (value === undefined || value === null) continue;
    if (!allowed.includes(value)) {
      report(onError, `The ${key} setting "${String(value).slice(0, 40)}" is not one of ${allowed.join(", ")}, so it was left as it was.`);
      continue;
    }
    if (value === "system") root.removeAttribute(`data-${key}`);
    else root.setAttribute(`data-${key}`, value);
    applied[key] = value;
  }
  return applied;
}

/** Reads stored settings; storage that throws, or holds something else, gives {}. */
export function load(key, { onError } = {}) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    report(onError, "Your appearance settings could not be read, so the defaults are used.", e);
    return {};
  }
}

export function save(key, settings, { onError } = {}) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(settings));
    return true;
  } catch (e) {
    report(onError, "Your appearance settings could not be saved on this device.", e);
    return false;
  }
}

/** Is a ui.tokens message? Accepts the plain object, the session envelope ({protocol, type, body}), or either as JSON text. */
export function readTokensMessage(data) {
  let m = data;
  if (typeof m === "string") {
    if (m.length > 512 * 1024) return null;
    try {
      m = JSON.parse(m);
    } catch {
      return null;
    }
  }
  if (!m || typeof m !== "object" || m.type !== "ui.tokens") return null;
  const body = m.body && typeof m.body === "object" ? m.body : m;
  return body;
}

let hostSheet = null;

/**
 * Applies a host's theme (a ui.tokens message's body) to this document:
 *   scheme or mode  light | dark: the colour mode
 *   theme, tint, contrast, density, motion: as in SETTINGS
 *   tokens  { "--aui-bg": "#2A2A2A", … }: CSS custom properties that win over the bundled theme.
 *           mazika's own names (--mz-*, what mazika's CSS reads today) are taken as aui's (--aui-*).
 *   fonts   [{ family, data: ArrayBuffer | Uint8Array, descriptors? }]: loaded with FontFace
 * Only custom properties with plain values are taken; anything else is refused with a sentence.
 * Returns { settings, tokens, fonts }: how many of each were applied.
 */
export function applyHostTokens(body, { root = globalThis.document?.documentElement, onError, prefix = PREFIX } = {}) {
  const result = { settings: 0, tokens: 0, fonts: 0 };
  if (!root || !body || typeof body !== "object") return result;
  const settings = {};
  for (const key of Object.keys(SETTINGS)) if (typeof body[key] === "string") settings[key] = body[key];
  if (body.scheme === "light" || body.scheme === "dark") settings.mode = body.scheme;
  result.settings = Object.keys(apply(settings, { root, onError })).length;

  if (body.tokens && typeof body.tokens === "object") {
    const decls = [];
    let refused = 0;
    for (const [rawName, value] of Object.entries(body.tokens).slice(0, MAX_TOKENS)) {
      const name = rawName.replace(/^--(?:mz|aui)-/, `--${prefix}-`);
      if (NAME.test(name) && typeof value === "string" && VALUE.test(value)) decls.push(`${name}: ${value.trim()} !important;`);
      else refused++;
    }
    if (refused) report(onError, `${refused} of the host's theme values were not plain CSS custom properties, so they were skipped.`);
    const css = `:root { ${decls.join(" ")} }`;
    const doc = root.ownerDocument;
    try {
      if (doc && "adoptedStyleSheets" in doc && typeof CSSStyleSheet === "function") {
        if (!hostSheet) {
          hostSheet = new CSSStyleSheet();
          doc.adoptedStyleSheets = [...doc.adoptedStyleSheets, hostSheet];
        }
        hostSheet.replaceSync(css);
        notify();
      } else {
        for (const d of decls) {
          const [n, ...rest] = d.replace(/ !important;$/, "").split(": ");
          root.style.setProperty(n, rest.join(": "));
        }
        notify();
      }
      result.tokens = decls.length;
    } catch (e) {
      report(onError, "The host's theme could not be applied, so the bundled theme stays.", e);
    }
  }

  if (Array.isArray(body.fonts) && typeof FontFace === "function" && root.ownerDocument?.fonts) {
    for (const f of body.fonts.slice(0, MAX_FONTS)) {
      const bytes = f?.data instanceof ArrayBuffer ? f.data : ArrayBuffer.isView(f?.data) ? f.data.buffer : null;
      if (!f || typeof f.family !== "string" || !/^[\w .-]{1,64}$/.test(f.family) || !bytes || bytes.byteLength > MAX_FONT_BYTES) {
        report(onError, "A font from the host was not a named font file under 2 MB, so it was skipped.");
        continue;
      }
      try {
        const face = new FontFace(f.family, bytes, f.descriptors && typeof f.descriptors === "object" ? f.descriptors : {});
        root.ownerDocument.fonts.add(face);
        face.load().catch((e) => report(onError, `The host's font ${f.family} could not be read.`, e));
        result.fonts++;
      } catch (e) {
        report(onError, `The host's font ${f.family} could not be loaded.`, e);
      }
    }
  }
  return result;
}

/** Forgets a host's tokens (when the frame is shown on its own again). */
export function clearHostTokens() {
  if (hostSheet) hostSheet.replaceSync("");
  notify();
}

const watchers = new Set();
let observer = null;
let queued = false;
// The settings, and the page's language and direction (a canvas or a label may depend on them).
const ATTRS = [...Object.keys(SETTINGS).map((k) => `data-${k}`), "lang", "dir"];
const QUERIES = ["(prefers-color-scheme: dark)", "(prefers-contrast: more)", "(prefers-reduced-motion: reduce)"];

function notify() {
  if (queued || !watchers.size) return;
  queued = true;
  queueMicrotask(() => {
    queued = false;
    for (const cb of [...watchers]) {
      try {
        cb();
      } catch (e) {
        globalThis.reportError?.(e);
      }
    }
  });
}

/**
 * Calls cb whenever the look may have changed: a setting on <html> (from this page, another
 * part of it, or a host), its lang or dir, the system's light, dark or contrast answer, or a
 * host's tokens.
 * Canvases redraw from it. Several changes in one task make one call. Returns a function that
 * stops watching. Where there is no document (a test, a worker) it watches nothing.
 */
export function watch(cb, { root = globalThis.document?.documentElement } = {}) {
  if (typeof cb !== "function") return () => {};
  watchers.add(cb);
  if (!observer && root && typeof MutationObserver === "function") {
    observer = new MutationObserver(notify);
    observer.observe(root, { attributes: true, attributeFilter: ATTRS });
    for (const q of QUERIES) globalThis.matchMedia?.(q)?.addEventListener?.("change", notify);
  }
  return () => watchers.delete(cb);
}
