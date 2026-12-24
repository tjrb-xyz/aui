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

export const CATALOGS = Object.freeze({
  "en": {
    "aui": "# SPDX-License-Identifier: MIT\n# aui's own words: the Look menu and the parts' fixed phrases. English is the source and the\n# fallback for every other language. Apps add their own catalogs beside this one; an id names\n# one meaning everywhere, so the same words reach every app, SDK and API.\n\n## The Look menu (controls.js mountLook) and an app's appearance settings\n\nlook = Look\n# The Look menu's button: { $skin } is the skin's name.\nlook-button = Look: { $skin }\nlook-skin = Skin\nlook-mode = Colour mode\nlook-tint = Temperature\nlook-contrast = Contrast\nlook-motion = Motion\nlook-language = Language\n\nskin-graphite = Graphite\nskin-mazika = Sticker Deck\nskin-pip = Pip\n\nmode-system = Auto\nmode-light = Light\nmode-dark = Dark\n\ntint-neutral = Neutral\ntint-cool = Cool\ntint-warm = Warm\n\ncontrast-system = Follow system\ncontrast-standard = Standard\ncontrast-more = More\n\nmotion-system = Auto\nmotion-full = Full\nmotion-reduced = Reduced\n\n# A language setting that follows the system or browser.\nlanguage-system = Auto\n\n## Knob (controls.js knob)\n\n# The value line of a knob that cannot move, with the reason.\nknob-value-reason = { $value }, { $reason }\n\n## Track colours (controls.js pickTrack): the eight colours a part, a track or a cue can take\n\ntrack-colour = Colour\ntrack-colour-1 = Orange\ntrack-colour-2 = Blue\ntrack-colour-3 = Yellow\ntrack-colour-4 = Purple\ntrack-colour-5 = Green\ntrack-colour-6 = Pink\ntrack-colour-7 = Lime\ntrack-colour-8 = Brown\n",
    "sound": "# SPDX-License-Identifier: MIT\n# The sound vocabulary the mazika apps share: the parts of a synth sound, its settings and their\n# units. An app maps its own parameter ids onto these ids (la7za: PARAMS in\n# crates/la7za-audio/src/patch.rs), so a setting has one name in every UI, API and SDK.\n# A setting's value is its long name (the accessible name); .short is its label on a knob.\n# A value reaches a unit as text the code wrote (its decimals and sign come from the setting's\n# unit rules, aui-docs/I18N.md); the catalog only places it with its unit.\n\n## Groups\n\nsound-oscillators = Oscillators\nsound-filter = Filter\nsound-filter-envelope = Filter envelope\nsound-amp-envelope = Amp envelope\nsound-pitch = Pitch\nsound-vibrato = Vibrato\n\n## Waveforms and filter kinds\n\nwave-sine = Sine\nwave-triangle = Triangle\nwave-saw = Saw\nwave-square = Square\n\nfilter-lowpass = Low-pass\nfilter-highpass = High-pass\nfilter-bandpass = Band-pass\n\n## Settings\n\n# { $wave } is a waveform's name (wave-*).\nsound-osc-level = { $wave } level\n    .short = { $wave }\nsound-osc-octave = { $wave } octave\n    .short = Oct\nsound-osc-detune = { $wave } detune\n    .short = Detune\nsound-noise = Noise level\n    .short = Noise\nsound-filter-kind = Filter type\n    .short = Type\nsound-frequency = Filter frequency\n    .short = Freq\nsound-resonance = Filter resonance\n    .short = Res\nsound-filter-amount = Filter envelope amount\n    .short = Env\nsound-filter-attack = Filter envelope attack\n    .short = Attack\nsound-filter-decay = Filter envelope decay\n    .short = Decay\nsound-filter-sustain = Filter envelope sustain\n    .short = Sustain\nsound-filter-release = Filter envelope release\n    .short = Release\nsound-amp-attack = Amp attack\n    .short = Attack\nsound-amp-decay = Amp decay\n    .short = Decay\nsound-amp-sustain = Amp sustain\n    .short = Sustain\nsound-amp-release = Amp release\n    .short = Release\nsound-pitch-start = Pitch envelope start\n    .short = Start\nsound-pitch-time = Pitch envelope time\n    .short = Settle\nsound-vibrato-rate = Vibrato rate\n    .short = Rate\nsound-vibrato-depth = Vibrato depth\n    .short = Depth\nsound-hold = Hold time\n    .short = Hold\n\n## Comparing two sounds\n\n# How one setting of another sound differs from this one. { $setting } is the setting's long\n# name: a knob's short label leans on its group's heading, which a list of differences lacks.\n# The arrow is a shape, so the state is not colour alone.\ncompare-higher = { $setting }: higher\n    .short = { $setting } ▲\ncompare-lower = { $setting }: lower\n    .short = { $setting } ▼\n# A setting with no order, such as the filter type: { $value } is the other sound's.\ncompare-other = { $setting }: { $value }\n    .short = { $value }\n# How alike two sounds are; { $percent } is a whole number from 0 to 100.\ncompare-similarity = { $percent }% similar\n\n## Units: { $value } is text, already rounded and signed\n\nunit-hz = { $value } Hz\nunit-khz = { $value } kHz\nunit-ms = { $value } ms\nunit-s = { $value } s\nunit-percent = { $value }%\nunit-q = Q { $value }\nunit-octaves = { $value } oct\nunit-semitones = { $value } st\nunit-cents = { $value } ct\nunit-off = off\n"
  },
  "ar": {
    "aui": "# SPDX-License-Identifier: MIT\n# Arabic. A first draft, to be reviewed by a native speaker. Ids missing here fall back to English.\n\n## The Look menu and an app's appearance settings\n\nlook = المظهر\nlook-button = المظهر: { $skin }\nlook-skin = السمة\nlook-mode = وضع الألوان\nlook-tint = حرارة الألوان\nlook-contrast = التباين\nlook-motion = الحركة\nlook-language = اللغة\n\nmode-system = تلقائي\nmode-light = فاتح\nmode-dark = داكن\n\ntint-neutral = محايد\ntint-cool = بارد\ntint-warm = دافئ\n\ncontrast-system = حسب النظام\ncontrast-standard = عادي\ncontrast-more = أعلى\n\nmotion-system = تلقائي\nmotion-full = كاملة\nmotion-reduced = مخفّفة\n\nlanguage-system = تلقائي\n\n## Knob\n\nknob-value-reason = { $value }، { $reason }\n\n## Track colours (controls.js pickTrack): the eight colours a part, a track or a cue can take\n\ntrack-colour = اللون\ntrack-colour-1 = برتقالي\ntrack-colour-2 = أزرق\ntrack-colour-3 = أصفر\ntrack-colour-4 = بنفسجي\ntrack-colour-5 = أخضر\ntrack-colour-6 = وردي\ntrack-colour-7 = ليموني\ntrack-colour-8 = بني\n",
    "sound": "# SPDX-License-Identifier: MIT\n# Arabic. A first draft, to be reviewed by a native speaker. Units keep their international\n# symbols (Hz, ms), so they come from English.\n\n## Groups\n\nsound-oscillators = المذبذبات\nsound-filter = المرشّح\nsound-filter-envelope = غلاف المرشّح\nsound-amp-envelope = غلاف مستوى الصوت\nsound-pitch = طبقة الصوت\nsound-vibrato = الاهتزاز\n\n## Waveforms and filter kinds\n\nwave-sine = جيبية\nwave-triangle = مثلثية\nwave-saw = منشارية\nwave-square = مربعة\n\nfilter-lowpass = تمرير منخفض\nfilter-highpass = تمرير عالٍ\nfilter-bandpass = تمرير نطاق\n\n## Settings\n\nsound-osc-level = مستوى الموجة { $wave }\n    .short = { $wave }\nsound-osc-octave = أوكتاف الموجة { $wave }\n    .short = أوكتاف\nsound-osc-detune = انحراف ضبط الموجة { $wave }\n    .short = الانحراف\nsound-noise = مستوى الضجيج\n    .short = ضجيج\nsound-filter-kind = نوع المرشّح\n    .short = النوع\nsound-frequency = تردد المرشّح\n    .short = التردد\nsound-resonance = رنين المرشّح\n    .short = الرنين\nsound-filter-amount = مقدار غلاف المرشّح\n    .short = الغلاف\nsound-filter-attack = هجوم غلاف المرشّح\n    .short = الهجوم\nsound-filter-decay = تلاشي غلاف المرشّح\n    .short = التلاشي\nsound-filter-sustain = ثبات غلاف المرشّح\n    .short = الثبات\nsound-filter-release = تحرير غلاف المرشّح\n    .short = التحرير\nsound-amp-attack = هجوم مستوى الصوت\n    .short = الهجوم\nsound-amp-decay = تلاشي مستوى الصوت\n    .short = التلاشي\nsound-amp-sustain = ثبات مستوى الصوت\n    .short = الثبات\nsound-amp-release = تحرير مستوى الصوت\n    .short = التحرير\nsound-pitch-start = بداية غلاف الطبقة\n    .short = البداية\nsound-pitch-time = زمن استقرار الطبقة\n    .short = الاستقرار\nsound-vibrato-rate = سرعة الاهتزاز\n    .short = السرعة\nsound-vibrato-depth = عمق الاهتزاز\n    .short = العمق\nsound-hold = مدة الإمساك\n    .short = الإمساك\n\n## Comparing two sounds\n\ncompare-higher = { $setting }: أعلى\n    .short = { $setting } ▲\ncompare-lower = { $setting }: أدنى\n    .short = { $setting } ▼\ncompare-other = { $setting }: { $value }\n    .short = { $value }\ncompare-similarity = متشابه بنسبة { $percent }٪\n\nunit-off = متوقف\n\nunit-percent = { $value }٪\n"
  }
});

/** How a value is worded, by unit name (i18n/units.json): see wordValue. */
export const UNITS = Object.freeze({
  "time": [
    {
      "below": 1,
      "message": "unit-ms",
      "times": 1000
    },
    {
      "message": "unit-s",
      "decimals": 2
    }
  ],
  "frequency": [
    {
      "below": 1000,
      "message": "unit-hz"
    },
    {
      "message": "unit-khz",
      "times": 0.001,
      "decimals": 1
    }
  ],
  "rate": [
    {
      "message": "unit-hz",
      "decimals": 1
    }
  ],
  "percent": [
    {
      "message": "unit-percent",
      "times": 100
    }
  ],
  "q": [
    {
      "message": "unit-q",
      "decimals": 2
    }
  ],
  "amount-octaves": [
    {
      "below": 0.05,
      "message": "unit-off"
    },
    {
      "message": "unit-octaves",
      "decimals": 1,
      "sign": true
    }
  ],
  "octaves": [
    {
      "message": "unit-octaves",
      "sign": true
    }
  ],
  "semitones": [
    {
      "message": "unit-semitones",
      "decimals": 1,
      "sign": true
    }
  ],
  "cents": [
    {
      "message": "unit-cents"
    }
  ],
  "cents-signed": [
    {
      "message": "unit-cents",
      "sign": true
    }
  ]
});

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
 *   value(v, unit)         a value in its unit's words (wordValue)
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
  // An argument given as { message, attr?, args? } is worded first, so an API can send a
  // setting as ids alone: { wave: { message: "wave-saw" } }, { setting: { message:
  // "sound-frequency", attr: "short" } }.
  const words = (args) => {
    if (!args) return null;
    const out = {};
    for (const [k, v] of Object.entries(args)) {
      const ref = v && typeof v === "object" && typeof v.message === "string";
      out[k] = !ref ? v : v.attr ? attr(v.message, v.attr, v.args) : t(v.message, v.args);
    }
    return out;
  };
  const format = (bundle, pattern, args, id) => {
    const errors = [];
    const text = bundle.formatPattern(pattern, words(args), errors);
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
  const value = (v, unit) => wordValue({ t }, v, unit);
  return Object.freeze({ locale: chain[0], dir: direction(chain[0]), t, attr, has, number, value, translate });
}

/**
 * A number as text, the same in every app and language: rounded half away from zero to
 * `decimals` places after multiplying by `times`, with U+2212 for minus and, when `sign` is set,
 * "+" for a value above zero. la7za-i18n (Rust) does the same; dist/i18n/value-cases.json holds
 * the cases both must pass.
 */
export function formatNumber(value, { times = 1, decimals = 0, sign = false } = {}) {
  const m = 10 ** decimals;
  const scaled = Math.abs(value * times) * m;
  const n = Math.floor(scaled + 0.5 + 1e-9 * Math.max(1, scaled));
  const text = (n / m).toFixed(decimals);
  if (n === 0) return text;
  if (value < 0) return `\u2212${text}`;
  return sign ? `+${text}` : text;
}

/**
 * A value in its unit's words. `unit` is a unit's name in UNITS ("time", "frequency"…) or a
 * list of rules, and the first rule that fits wins:
 *   { below?: number, message: string, times?: number, decimals?: number, sign?: boolean }
 * A rule fits when it has no `below` or the value is under it. The number goes to the message
 * as { $value }. Example, a time: [{ below: 1, message: "unit-ms", times: 1000 },
 * { message: "unit-s", decimals: 2 }].
 */
export function wordValue(l10n, value, unit) {
  const rules = Array.isArray(unit) ? unit : (UNITS[unit] ?? []);
  const rule = rules.find((r) => r.below === undefined || r.below === null || value < r.below) ?? rules[rules.length - 1];
  if (!rule) return formatNumber(value);
  return l10n.t(rule.message, { value: formatNumber(value, rule) });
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
