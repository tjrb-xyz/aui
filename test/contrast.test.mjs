// SPDX-License-Identifier: MIT
// Contrast: every pair the parts draw meets its floor in every palette of every theme
// (WCAG 2.x relative luminance; floors: primary text 7, text 4.5, graphics 3).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadThemes } from "../scripts/gen-tokens.mjs";

function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
export function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const SURFACES = ["bg", "surface", "surface-raised", "surface-sunken"];
/** [id, foreground, backgrounds, floor, what the CSS draws] */
export const PAIRS = [
  ["text-1", "text-1", SURFACES, 7, "words and numbers on every surface"],
  ["text-2", "text-2", SURFACES, 4.5, "captions and row details"],
  ["text-3", "text-3", ["surface", "surface-raised", "surface-sunken"], 4.5, "placeholders and quiet text"],
  ["text-1-tint", "text-1", ["accent-tint"], 7, "a selected row, an info banner"],
  ["text-2-tint", "text-2", ["accent-tint"], 4.5, "a selected row's details"],
  ["on-accent", "on-accent", ["accent", "accent-hover"], 4.5, "primary buttons, lit buttons, a sounding pad"],
  ["on-chip", "on-chip", ["chip"], 7, "a fill tag, a toast"],
  ["on-live", "on-live", ["live"], 4.5, "the LIVE tag"],
  ["ok", "ok", ["surface", "surface-raised"], 4.5, "a Saved tag"],
  ["border-strong", "border-strong", ["bg", "surface", "surface-raised"], 3, "control boundaries"],
  ["outline", "outline", SURFACES, 3, "selection outlines, destructive buttons"],
  ["focus", "focus", SURFACES, 3, "the focus ring"],
  ["arc-dial", "arc", ["dial"], 3, "a value bar's fill in its dial, a knob's arc"],
  ["on-arc", "on-arc", ["arc"], 3, "the ink waveform on a Graphite region"],
  ["frame", "lit-frame", ["surface-sunken", "surface", "surface-raised"], 3, "a lit frame, a step's hit (Graphite)"],
  ["playhead", "playhead", ["surface-sunken", "accent-tint"], 3, "the playhead over a waveform"],
];

/** Pairs only one face draws: [faces, id, foreground, backgrounds, floor, what]. */
export const FACE_PAIRS = [
  [["sticker"], "arc-tint", "arc", ["accent-tint"], 3, "the waveform inside a Sticker Deck region"],
  [["sticker"], "arc-well", "arc", ["surface-sunken"], 3, "the played part of a waveform in its well"],
];

export function check(colours, pairs = PAIRS) {
  const failures = [];
  for (const [id, fg, bgs, floor] of pairs) {
    for (const bg of bgs) {
      const r = ratio(colours[fg], colours[bg]);
      if (!(r >= floor)) failures.push(`${id}: ${fg} ${colours[fg]} on ${bg} ${colours[bg]} is ${r.toFixed(2)}, under ${floor}`);
    }
  }
  return failures;
}

const { graphite, sticker, pip } = loadThemes();
for (const [name, theme, face] of [["Graphite", graphite, "flat"], ["Sticker Deck", sticker, "sticker"], ["Pip", pip, "sticker"]]) {
  const pairs = [...PAIRS, ...FACE_PAIRS.filter(([faces]) => faces.includes(face)).map(([, ...pair]) => pair)];
  for (const [id, palette] of Object.entries(theme.palettes)) {
    test(`${name} ${id} meets every floor`, () => {
      assert.deepEqual(check(palette.colours, pairs), []);
    });
  }
}

test("words on a track colour (a swatch, a named part of a waveform) read in every palette", () => {
  const low = [];
  for (const [name, theme] of [["Graphite", graphite], ["Sticker Deck", sticker], ["Pip", pip]]) {
    for (const [id, palette] of Object.entries(theme.palettes)) {
      palette.tracks.forEach((t, i) => {
        if (ratio(t.line, t.tint) < 4.5) low.push(`${name} ${id} track ${i + 1}: line on tint ${ratio(t.line, t.tint).toFixed(2)}`);
        if (theme === graphite && ratio(palette.colours["on-track"], t.solid) < 4.5) low.push(`${name} ${id} track ${i + 1}: on-track ${ratio(palette.colours["on-track"], t.solid).toFixed(2)}`);
      });
    }
  }
  assert.deepEqual(low, []);
});

test("Pip is Sticker Deck with only its accent family changed", () => {
  for (const mode of ["light", "dark"]) {
    const changed = Object.keys(pip.palettes[mode].colours).filter((r) => pip.palettes[mode].colours[r] !== sticker.palettes[mode].colours[r]);
    assert.deepEqual(changed.filter((r) => !["accent", "accent-hover", "arc", "on-accent", "on-arc"].includes(r)), [], `${mode}: only the accent family`);
    assert.ok(changed.includes("accent") && changed.includes("arc"), `${mode}: the accent and the arc are Pip's`);
  }
});

test("the check fails a planted broken palette", () => {
  const broken = { ...graphite.palettes["dark-neutral-standard"].colours, "text-2": "#555555" };
  assert.ok(check(broken).some((f) => f.startsWith("text-2:")));
});
