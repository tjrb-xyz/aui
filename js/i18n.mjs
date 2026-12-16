// SPDX-License-Identifier: MIT
// i18n: one set of words for every mazika app, in Project Fluent catalogs (projectfluent.org).
//
// aui's catalogs (i18n/<locale>/*.ftl: the kit's own words and the shared sound vocabulary) are
// built into this file; an app adds its own catalogs. A message id names one meaning in every
// UI, API and SDK, so an app's server can word the same ids from the same files (la7za does,
// with Fluent's Rust implementation). English is the source and the fallback.
//
// Needs Fluent's bundle (dist/fluent-bundle.js, Apache-2.0, which defines globalThis.FluentBundle)
// loaded first. The build writes dist/i18n.mjs and dist/i18n.js (globalThis.auiI18n).

export const CATALOGS = Object.freeze({}); // filled in by scripts/build.mjs from i18n/

/** The source language, and the fallback for every message. */
export const SOURCE_LOCALE = "en";

/** The languages aui has words in. */
export const LOCALES = Object.freeze(Object.keys(CATALOGS));

/** Message attributes an element may take from its message (translate()). */
const SAFE_ATTRIBUTES = ["title", "aria-label", "aria-description", "placeholder", "alt"];
const RTL_LANGUAGES = new Set(["ar", "arc", "ckb", "dv", "fa", "he", "ks", "ku", "ps", "sd", "syr", "ug", "ur", "yi"]);

function report(onError, sentence, cause) {
  if (onError) onError({ source: "aui.i18n", sentence, cause: cause === undefined ? undefined : String(cause) });
}

/** "rtl" or "ltr" for a language tag, from the platform where it says, else from the language. */
export function direction(locale) {
  try {
    const l = new Intl.Locale(locale);
    const info = typeof l.getTextInfo === "function" ? l.getTextInfo() : l.textInfo;
    if (info?.direction === "rtl" || info?.direction === "ltr") return info.direction;
  } catch {
    // Not a valid tag: decide from its first part.
  }
  return RTL_LANGUAGES.has(String(locale).split(/[-_]/)[0].toLowerCase()) ? "rtl" : "ltr";
}

/**
 * The best of the available languages for the requested ones (a person's choice first, then the
 * browser's or system's list): an exact match, then the same language with another region.
 */
export function negotiate(requested, available = LOCALES, fallback = SOURCE_LOCALE) {
  const list = (Array.isArray(requested) ? requested : [requested]).filter((r) => typeof r === "string" && r);
  const lower = available.map((a) => a.toLowerCase());
  for (const r of list) {
    const want = r.replace("_", "-").toLowerCase();
    const exact = lower.indexOf(want);
    if (exact >= 0) return available[exact];
    const base = want.split("-")[0];
    const same = lower.findIndex((a) => a.split("-")[0] === base);
    if (same >= 0) return available[same];
  }
  return fallback;
}

/**
 * A localizer for one language: aui's catalogs plus the app's (resources: { locale: [ftl text] }),
 * falling back to English message by message.
 *   t(id, args)            the message's words
 *   attr(id, name, args)   one of its attributes (a setting's .short label)
 *   has(id)                whether any catalog in the chain has it
 *   translate(root)        fills every [data-l10n-id] under root (text, and title, aria-label,
 *                          placeholder… from the message's attributes); data-l10n-args is JSON
 *   number(value, options) Intl.NumberFormat in this language
 * A missing message or a broken pattern is reported once through onError and shows its id.
 */
export function createL10n({ locale = SOURCE_LOCALE, resources = {}, onError } = {}) {
  const F = globalThis.FluentBundle;
  if (!F?.FluentBundle) throw new Error("Load Fluent's bundle (dist/fluent-bundle.js) before aui's i18n.");
  const chain = [...new Set([locale, SOURCE_LOCALE])];
  const reported = new Set();
  const once = (key, sentence, cause) => {
    if (reported.has(key)) return;
    reported.add(key);
    report(onError, sentence, cause);
  };
  const bundles = chain.map((l) => {
    const bundle = new F.FluentBundle(l);
    for (const text of [...Object.values(CATALOGS[l] ?? {}), ...(resources[l] ?? [])]) {
      const errors = bundle.addResource(new F.FluentResource(text));
      if (errors.length) once(`parse:${l}`, `Some ${l} words could not be read, so English is used for them.`, errors[0]);
    }
    return bundle;
  });
  const find = (id) => {
    for (const bundle of bundles) {
      const message = bundle.getMessage(id);
      if (message) return [bundle, message];
    }
    return [null, null];
  };
  const format = (bundle, pattern, args, id) => {
    const errors = [];
    const text = bundle.formatPattern(pattern, args ?? null, errors);
    if (errors.length) once(`format:${id}`, `The words for ${id} are missing a value.`, errors[0]);
    return text;
  };
  const t = (id, args) => {
    const [bundle, message] = find(id);
    if (!message?.value) {
      once(`missing:${id}`, `There are no words for ${id} yet.`);
      return id;
    }
    return format(bundle, message.value, args, id);
  };
  const attr = (id, name, args) => {
    const [bundle, message] = find(id);
    const pattern = message?.attributes?.[name];
    if (!pattern) return t(id, args);
    return format(bundle, pattern, args, `${id}.${name}`);
  };
  const has = (id) => find(id)[1] !== null;
  const number = (value, options) => new Intl.NumberFormat(chain[0], options).format(value);
  const translate = (root) => {
    for (const el of root?.querySelectorAll?.("[data-l10n-id]") ?? []) {
      let args = null;
      if (el.dataset.l10nArgs) {
        try {
          args = JSON.parse(el.dataset.l10nArgs);
        } catch (e) {
          once(`args:${el.dataset.l10nId}`, `The values for ${el.dataset.l10nId} are not JSON.`, e);
        }
      }
      const [bundle, message] = find(el.dataset.l10nId);
      if (!message) {
        once(`missing:${el.dataset.l10nId}`, `There are no words for ${el.dataset.l10nId} yet.`);
        continue;
      }
      if (message.value) el.textContent = format(bundle, message.value, args, el.dataset.l10nId);
      for (const name of SAFE_ATTRIBUTES) {
        if (message.attributes?.[name]) el.setAttribute(name, format(bundle, message.attributes[name], args, `${el.dataset.l10nId}.${name}`));
      }
    }
  };
  return Object.freeze({ locale: chain[0], dir: direction(chain[0]), t, attr, has, number, translate });
}

/** Puts a localizer's language and direction on <html> (or another root). */
export function applyLocale(l10n, root = globalThis.document?.documentElement) {
  if (!root || !l10n) return;
  root.setAttribute("lang", l10n.locale);
  root.setAttribute("dir", l10n.dir);
}

/** A language's own name for itself (العربية, English), for a language menu. */
export function autonym(locale) {
  try {
    const name = new Intl.DisplayNames([locale], { type: "language" }).of(locale);
    return name ? name.charAt(0).toLocaleUpperCase(locale) + name.slice(1) : locale;
  } catch {
    return locale;
  }
}
