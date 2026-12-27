// SPDX-License-Identifier: MIT
// Writes dist/tokens.css and dist/tokens.json from tokens/*.json.
//
// Settings live on <html>, one meaning each:
//   data-theme    graphite (the default, also when absent) | mazika (Sticker Deck) | pip (Pip:
//                 Sticker Deck with a Lilac accent family)
//   data-mode     light | dark; anything else, or none, follows the system
//   data-tint     neutral | cool | warm (Graphite's temperature)
//   data-contrast standard | more; anything else, or none, follows the system
//   data-density  compact | comfortable | touch
//   data-motion   full | reduced; none follows the system
// CSS does the switching. Colours are precomputed #RRGGBB: no light-dark(), no color-mix().

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const PREFIX = "aui";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(readFileSync(join(root, "tokens", f), "utf8"));

export function loadThemes() {
  const shared = read("shared.json");
  const sticker = read("sticker-deck.json");
  const graphite = read("graphite.json");
  // The brand mark's green belongs to no theme: one for every palette, darker on Graphite's greys.
  for (const pal of Object.values(sticker.palettes)) pal.colours.brand = shared.brand.ink;
  for (const pal of Object.values(graphite.palettes)) pal.colours.brand = pal.tone === "light" ? shared.brand["ink-on-grey"] : shared.brand.ink;
  const pipFile = read("pip.json");
  if (pipFile.extends !== sticker.id) throw new Error(`Pip extends "${pipFile.extends}", which is not Sticker Deck.`);
  // Pip's palettes are Sticker Deck's with Pip's accent family laid over them, per mode.
  const palettes = Object.fromEntries(Object.entries(sticker.palettes).map(([mode, pal]) => [mode, { ...pal, colours: { ...pal.colours, ...pipFile.modes[mode] } }]));
  const pip = { ...pipFile, palettes };
  return { shared, graphite, sticker, pip };
}

const v = (name) => `--${PREFIX}-${name}`;
const rem = (px) => `${+(px / 16).toFixed(4)}rem`;

function block(selector, decls, indent = "") {
  const body = decls.map(([k, val]) => `${indent}  ${k}: ${val};`).join("\n");
  return `${indent}${selector} {\n${body}\n${indent}}`;
}

function colourDecls(palette, roles) {
  const out = [["color-scheme", palette.tone]];
  for (const r of roles) {
    const c = palette.colours[r];
    if (c === undefined) throw new Error(`Palette ${palette.tone}/${palette.tint}/${palette.contrast} has no colour for "${r}".`);
    out.push([v(r), c]);
  }
  palette.tracks.forEach((t, i) => {
    out.push([v(`trk-${i + 1}`), t.solid], [v(`trk-${i + 1}-tint`), t.tint], [v(`trk-${i + 1}-line`), t.line]);
  });
  out.push([v("hazard-stripes"), `repeating-linear-gradient(45deg, var(${v("hazard")}) 0 4px, var(${v("hazard-paper")}) 4px 8px)`]);
  return out;
}

function shapeDecls(theme) {
  const t = theme.type;
  const out = [
    [v("font-display"), t.families.display],
    [v("font-ui"), t.families.ui],
    [v("font-mono"), t.families.mono],
    [v("weight-display"), t.weights.display],
    [v("weight-regular"), t.weights.regular],
    [v("weight-semibold"), t.weights.semibold],
    [v("weight-bold"), t.weights.bold],
  ];
  for (const [role, s] of Object.entries(t.scale)) {
    out.push([v(`size-${role}`), rem(s.size)]);
    if (s.line) out.push([v(`leading-${role}`), rem(s.line)]);
  }
  out.push([v("tag-tracking"), t.tagTracking]);
  for (const [k, px] of Object.entries(theme.radius)) out.push([v(`radius-${k}`), `${px}px`]);
  for (const [k, px] of Object.entries(theme.line)) out.push([v(`line-${k}`), `${px}px`]);
  // Unitless geometry, because an SVG viewBox needs the number; the radii are lengths.
  for (const [k, n] of Object.entries(theme.geometry)) out.push([v(k), /-r$/.test(k) || /^pbtn|knob/.test(k) ? `${n}px` : n]);
  // Variant tokens: how a theme draws the parts' shared states, so no part's CSS names a theme.
  // A flat theme (Graphite) has square corners, no stamps, and lights a chosen thing in the
  // accent inside a 2px lit frame; a sticker theme has pills, stamps, and a tint with an ink outline.
  const flat = theme.radius.pill <= 4;
  const c = (name) => `var(${v(name)})`;
  out.push(
    [v("stamp"), flat ? "none" : `0 2px 0 ${c("shadow-stamp")}`],
    [v("btn-height"), flat ? "24px" : "28px"],
    [v("btn-radius"), flat ? c("radius-sm") : c("radius-pill")],
    [v("btn-pad"), flat ? "8px" : "12px"],
    [v("press-shift"), flat ? "0px" : "2px"],
    [v("sel-bg"), flat ? c("accent") : c("accent-tint")],
    [v("sel-fg"), flat ? c("on-accent") : c("text-1")],
    [v("sel-frame"), flat ? c("lit-frame") : c("outline")],
    [v("sel-shadow"), flat ? "none" : c("stamp")],
    [v("row-sel-bg"), c("accent-tint")],
    [v("lifted-shadow"), flat ? `0 16px 40px ${c("scrim")}` : `0 16px 40px ${c("scrim")}, 0 2px 0 ${c("shadow-stamp")}`],
    // The face: which way a canvas part draws (aui's drawWave reads it). flat or sticker.
    [v("face"), flat ? "flat" : "sticker"],
    // Knob (mazika ux-spec §9.5, §9.7): Graphite is 32px, a 2px arc inside a 4px dial and a
    // needle from the centre, no cap; Sticker Deck is 44px, a 4px arc on a 4px ring and a
    // sticker cap with an ink outline, a stamp and a short pointer.
    [v("knob-size"), flat ? "32px" : "44px"],
    [v("knob-ring"), "4px"],
    [v("knob-cap-gap"), flat ? "0px" : "3px"],
    [v("knob-cap-bg"), flat ? "transparent" : c("surface-raised")],
    [v("knob-cap-line"), flat ? "0px" : c("line-control")],
    [v("knob-cap-shadow"), flat ? "none" : `0 2px 0 ${c("shadow-stamp")}`],
    [v("knob-needle-top"), flat ? "4px" : "10px"],
    [v("knob-needle-len"), flat ? "calc(50% - 4px)" : "28%"],
  );
  return out;
}

function sharedDecls(shared) {
  return [
    [v("focus-width"), `${shared.focus.width}px`],
    [v("focus-offset"), `${shared.focus.offset}px`],
    [v("dur-press"), `${shared.motion.press}ms`],
    [v("dur-quick"), `${shared.motion.quick}ms`],
    [v("dur-move"), `${shared.motion.move}ms`],
    [v("dur-panel"), `${shared.motion.panel}ms`],
    [v("ease-out"), shared.motion["ease-out"]],
    [v("ease-pop"), shared.motion.pop],
    [v("target-min"), `${shared.target.compact}px`],
  ];
}

export function generate() {
  const { shared, graphite, sticker, pip } = loadThemes();
  const roles = shared.roles;
  const parts = [];
  // Sticker Deck's family: Sticker Deck and the themes that extend it (Pip).
  const family = [sticker.id, pip.id];
  const G = `:root${family.map((id) => `:not([data-theme="${id}"])`).join("")}`;
  const S = `:root:is(${family.map((id) => `[data-theme="${id}"]`).join(", ")})`;
  const P = `:root[data-theme="${pip.id}"]`;

  parts.push(`/* Generated by scripts/gen-tokens.mjs from tokens/*.json. Do not edit. SPDX-License-Identifier: MIT */`);
  parts.push(block(":root", sharedDecls(shared)));
  parts.push(block(':root[data-density="touch"]', [[v("target-min"), `${shared.target.touch}px`]]));
  const still = ["press", "quick", "move", "panel"].map((k) => [v(`dur-${k}`), "0ms"]);
  parts.push(`@media (prefers-reduced-motion: reduce) {\n${block(':root:not([data-motion="full"])', still, "  ")}\n}`);
  parts.push(block(':root[data-motion="reduced"]', still));

  // Graphite: the default theme. Light and standard are the unconditional base; the system's
  // answer (prefers-color-scheme, prefers-contrast) wins only where the setting follows it.
  parts.push(`/* Graphite (default) */`);
  parts.push(block(G, shapeDecls(graphite)));
  const more = graphite.lineMore;
  parts.push(`@media (prefers-contrast: more) {\n${block(`${G}:not([data-contrast="standard"])`, [[v("line-control"), `${more.control}px`], [v("line-outline"), `${more.outline}px`]], "  ")}\n}`);
  parts.push(block(`${G}[data-contrast="more"]`, [[v("line-control"), `${more.control}px`], [v("line-outline"), `${more.outline}px`]]));
  const tintSel = { neutral: ':not([data-tint="cool"]):not([data-tint="warm"])', cool: '[data-tint="cool"]', warm: '[data-tint="warm"]' };
  const media = (q, sel, decls) => `@media ${q} {\n${block(sel, decls, "  ")}\n}`;
  for (const tint of ["neutral", "cool", "warm"]) {
    const T = G + tintSel[tint];
    const p = (tone, contrast) => {
      const pal = graphite.palettes[`${tone}-${tint}-${contrast}`];
      if (!pal) throw new Error(`Graphite has no ${tone}-${tint}-${contrast} palette.`);
      return colourDecls(pal, roles);
    };
    parts.push(`/* Graphite · ${tint} */`);
    parts.push(block(`${T}:not([data-mode="dark"]):not([data-contrast="more"])`, p("light", "standard")));
    parts.push(block(`${T}:not([data-mode="dark"])[data-contrast="more"]`, p("light", "more")));
    parts.push(media("(prefers-contrast: more)", `${T}:not([data-mode="dark"]):not([data-contrast="standard"])`, p("light", "more")));
    parts.push(block(`${T}[data-mode="dark"]:not([data-contrast="more"])`, p("dark", "standard")));
    parts.push(media("(prefers-color-scheme: dark)", `${T}:not([data-mode="light"]):not([data-contrast="more"])`, p("dark", "standard")));
    parts.push(block(`${T}[data-mode="dark"][data-contrast="more"]`, p("dark", "more")));
    parts.push(media("(prefers-contrast: more)", `${T}[data-mode="dark"]:not([data-contrast="standard"])`, p("dark", "more")));
    parts.push(media("(prefers-color-scheme: dark)", `${T}:not([data-mode="light"])[data-contrast="more"]`, p("dark", "more")));
    parts.push(media("(prefers-color-scheme: dark) and (prefers-contrast: more)", `${T}:not([data-mode="light"]):not([data-contrast="standard"])`, p("dark", "more")));
  }

  // Sticker Deck: light and dark. Under More it keeps its palette and thickens its lines.
  parts.push(`/* Sticker Deck */`);
  parts.push(block(S, [...shapeDecls(sticker), ...colourDecls(sticker.palettes.light, roles)]));
  parts.push(media("(prefers-color-scheme: dark)", `${S}:not([data-mode="light"])`, colourDecls(sticker.palettes.dark, roles)));
  parts.push(block(`${S}[data-mode="dark"]`, colourDecls(sticker.palettes.dark, roles)));
  parts.push(media("(prefers-contrast: more)", `${S}:not([data-contrast="standard"])`, [[v("line-control"), "2px"], [v("line-outline"), "2px"]]));
  parts.push(block(`${S}[data-contrast="more"]`, [[v("line-control"), "2px"], [v("line-outline"), "2px"]]));

  // Pip: only its accent family, laid over Sticker Deck's light and both dark blocks.
  const accentOnly = (mode) => Object.entries(pip.modes[mode]).map(([role, hex]) => [v(role), hex]);
  parts.push(`/* Pip (Sticker Deck with a Lilac accent family) */`);
  parts.push(block(P, accentOnly("light")));
  parts.push(media("(prefers-color-scheme: dark)", `${P}:not([data-mode="light"])`, accentOnly("dark")));
  parts.push(block(`${P}[data-mode="dark"]`, accentOnly("dark")));

  // Track identity: [data-track="N"] gives a subtree its track's colour, tint and line.
  for (let n = 1; n <= 8; n++) {
    parts.push(block(`[data-track="${n}"]`, [["--trk", `var(${v(`trk-${n}`)})`], ["--trk-tint", `var(${v(`trk-${n}-tint`)})`], ["--trk-line", `var(${v(`trk-${n}-line`)})`]]));
  }
  const css = parts.join("\n") + "\n";

  const json = {
    $comment: "Generated by scripts/gen-tokens.mjs. Every theme's colours per palette, for apps that send a theme to a framed view (ui.tokens) or draw on a canvas.",
    prefix: PREFIX,
    roles,
    themes: {
      graphite: { name: graphite.name, default: true, palettes: graphite.palettes },
      [sticker.id]: { name: sticker.name, palettes: sticker.palettes },
      [pip.id]: { name: pip.name, extends: sticker.id, palettes: pip.palettes },
    },
    tracks: shared.tracks,
  };
  return { css, json };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { css, json } = generate();
  mkdirSync(join(root, "dist"), { recursive: true });
  writeFileSync(join(root, "dist", "tokens.css"), css);
  writeFileSync(join(root, "dist", "tokens.json"), JSON.stringify(json, null, 2) + "\n");
  console.log(`dist/tokens.css ${css.length} bytes`);
}
