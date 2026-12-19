// SPDX-License-Identifier: MIT
// i18n: the catalogs parse, every language says only what English says, every id the parts use
// exists, and the localizer negotiates, falls back and gives a direction.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readCatalogs } from "../scripts/build.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
globalThis.FluentBundle = createRequire(import.meta.url)("../vendor/fluent-bundle-0.19.1.js");
const { FluentResource } = globalThis.FluentBundle;
const catalogs = readCatalogs();
const i18n = await import(`data:text/javascript,${encodeURIComponent(readFileSync(join(root, "dist", "i18n.mjs"), "utf8"))}`);

const ids = (text) => {
  const res = new FluentResource(text);
  return new Map(res.body.filter((m) => !m.id.startsWith("-")).map((m) => [m.id, Object.keys(m.attributes ?? {}).sort()]));
};

test("every catalog parses cleanly, with an SPDX line", () => {
  for (const [locale, files] of Object.entries(catalogs)) {
    for (const [name, text] of Object.entries(files)) {
      const bundle = new globalThis.FluentBundle.FluentBundle(locale);
      assert.deepEqual(bundle.addResource(new FluentResource(text)), [], `${locale}/${name}.ftl`);
      assert.match(text, /SPDX-License-Identifier: MIT/, `${locale}/${name}.ftl`);
    }
  }
});

test("English is the source: other languages add no ids and no attributes of their own", () => {
  assert.ok(catalogs.en, "English is there");
  for (const [locale, files] of Object.entries(catalogs)) {
    if (locale === "en") continue;
    for (const [name, text] of Object.entries(files)) {
      const source = ids(catalogs.en[name] ?? "");
      for (const [id, attrs] of ids(text)) {
        assert.ok(source.has(id), `${locale}/${name}.ftl: ${id} is not in English`);
        for (const a of attrs) assert.ok(source.get(id).includes(a), `${locale}/${name}.ftl: ${id}.${a} is not in English`);
      }
    }
  }
});

test("every word the parts ask for is in English", () => {
  const en = new Map([...ids(catalogs.en.aui), ...ids(catalogs.en.sound)]);
  const src = readFileSync(join(root, "js", "controls.mjs"), "utf8");
  const asked = [...src.matchAll(/\.t\("([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.ok(asked.length >= 5);
  for (const id of asked) assert.ok(en.has(id), id);
  const { SETTINGS, THEMES } = await_appearance;
  for (const s of ["mode", "tint", "contrast", "motion"]) for (const v of SETTINGS[s]) assert.ok(en.has(`${s}-${v}`), `${s}-${v}`);
  for (const t of THEMES) assert.ok(en.has(`skin-${t.id}`), `skin-${t.id}`);
});
const await_appearance = await import("../js/appearance.mjs");

test("the localizer: a language's words, English where it has none, and its direction", () => {
  const errors = [];
  const ar = i18n.createL10n({ locale: "ar", onError: (e) => errors.push(e) });
  assert.equal(ar.locale, "ar");
  assert.equal(ar.dir, "rtl");
  assert.match(ar.t("look-skin"), /السمة/);
  assert.match(ar.t("skin-graphite"), /Graphite/, "a skin's name falls back to English");
  assert.equal(ar.t("no-such-id"), "no-such-id");
  assert.equal(errors.length, 1);
  assert.match(errors[0].sentence, /no words for no-such-id/);
  const en = i18n.createL10n({ locale: "en", resources: { en: ["app-hello = Hello, { $name }"] } });
  assert.equal(en.dir, "ltr");
  assert.equal(en.t("app-hello", { name: "lilly" }).replace(/[⁨⁩]/g, ""), "Hello, lilly");
  assert.equal(en.attr("sound-frequency", "short"), "Freq");
  assert.equal(en.t("unit-khz", { value: 1.2 }).replace(/[⁨⁩]/g, ""), "1.2 kHz");
});

test("negotiation: exact, then the same language elsewhere, then English", () => {
  assert.equal(i18n.negotiate(["ar-EG", "en"]), "ar");
  assert.equal(i18n.negotiate(["fr-FR", "de"]), "en");
  assert.equal(i18n.negotiate([undefined, "", "en-GB"]), "en");
  assert.equal(i18n.direction("he"), "rtl");
  assert.equal(i18n.direction("fa-IR"), "rtl");
  assert.equal(i18n.direction("ja"), "ltr");
});

test("values are worded by unit, as dist/i18n/value-cases.json says (la7za-i18n passes the same cases)", () => {
  const { cases } = JSON.parse(readFileSync(join(root, "i18n", "value-cases.json"), "utf8"));
  for (const c of cases) {
    const l10n = i18n.createL10n({ locale: c.locale });
    assert.equal(l10n.value(c.value, c.unit), c.expect, `${c.locale} ${c.value} ${c.unit}`);
  }
  for (const [name, rules] of Object.entries(i18n.UNITS)) {
    for (const rule of rules) assert.ok(ids(catalogs.en.sound).has(rule.message), `${name}: ${rule.message} is in sound.ftl`);
  }
});

test("an argument can be another message, worded first", () => {
  const l10n = i18n.createL10n({ locale: "en" });
  const strip = (s) => s.replace(/[⁨⁩]/g, "");
  assert.equal(strip(l10n.t("sound-osc-level", { wave: { message: "wave-saw" } })), "Saw level");
  assert.equal(strip(l10n.attr("compare-higher", "short", { setting: { message: "sound-frequency" } })), "Filter frequency ▲");
  assert.equal(strip(l10n.attr("compare-higher", "short", { setting: { message: "sound-frequency", attr: "short" } })), "Freq ▲");
  assert.equal(i18n.formatNumber(-2.5, { decimals: 0 }), "−3");
  assert.equal(i18n.formatNumber(2.5, { sign: true }), "+3");
});
