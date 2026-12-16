// SPDX-License-Identifier: MIT
// controls: the parts that need a script. A knob (drag, keys, double-click), a waveform drawn
// in the skin's face, and the Look menu (skin, colour mode, temperature, contrast).
//
// Framework-free, like appearance. The build writes dist/controls.mjs (an ES module that
// imports ./appearance.mjs) and dist/controls.js (a plain script that defines
// globalThis.auiControls and uses globalThis.auiAppearance, so load appearance.js first).
// Presentation only: no audio, MIDI, storage of its own or network. The app passes its words in.

import { apply, load, save, watch, THEMES, SETTINGS } from "./appearance.mjs";

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

function report(onError, sentence, cause) {
  if (onError) onError({ source: "aui.controls", sentence, cause: cause === undefined ? undefined : String(cause) });
}

// ------------------------------------------------------------------------------------ knob

function el(tag, cls, text) {
  const e = globalThis.document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * Makes a knob: the DOM of css/knob.css, bound by bindKnob. Options as bindKnob, plus
 *   label   the short name shown above the dial (name is the long one, for assistive tech)
 *   size    32 | 44 | 56 | 72 (default: the skin's)
 *   center  the arc grows from 12 o'clock
 *   track   1-8: the arc in that track's colour
 * Returns the element; its controller is element.auiKnob.
 */
export function knob(options = {}) {
  const root = el("div", "aui-knob");
  if (options.size) root.dataset.size = String(options.size);
  if (options.center) root.dataset.center = "";
  if (options.track) root.dataset.track = String(options.track);
  const dial = el("span", "aui-knob__dial");
  dial.setAttribute("aria-hidden", "true");
  dial.append(el("span", "aui-knob__cap"), el("span", "aui-knob__needle"));
  root.append(el("span", "aui-knob__label", options.label ?? options.name ?? ""), dial, el("span", "aui-knob__value"));
  bindKnob(root, options);
  return root;
}

/**
 * Binds a knob element (css/knob.css's DOM):
 *   name          its long name (aria-label); default the label's words
 *   min, max      the range (default 0-1); scale "log" for frequencies and times (min above 0)
 *   value         the starting value; defaultValue is where a double-click returns (default: value)
 *   step          the value's step (a key press moves one, Page Up/Down ten); default 1/100 of the travel
 *   format(v)     the value's words (shown below the dial and as aria-valuetext)
 *   onInput(v)    while it moves; onChange(v) once a drag or a key press ends
 *   disabled      a reason (words): the knob does not move, and says why in its value line
 * Drag up or right to raise it (Shift for fine moves). Returns { value, set(v), reset(), disable(reason) }.
 */
export function bindKnob(root, options = {}) {
  const { min = 0, max = 1, scale = "linear", format = (v) => String(Math.round(v * 100) / 100), onInput, onChange, onError } = options;
  const log = scale === "log" && min > 0 && max > min;
  if (scale === "log" && !log) report(onError, `The knob ${options.name ?? ""} needs a range above 0 for a log scale, so it moves in even steps.`);
  const toPos = (v) => (log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min || 1));
  const fromPos = (p) => (log ? min * (max / min) ** p : min + p * (max - min));
  const quantise = (v) => (options.step && !log ? Math.round((v - min) / options.step) * options.step + min : v);
  const keyStep = options.step && !log ? options.step / (max - min || 1) : 0.01;
  const valueEl = root.querySelector(".aui-knob__value");
  let value = clamp(Number.isFinite(options.value) ? options.value : min, Math.min(min, max), Math.max(min, max));
  const defaultValue = Number.isFinite(options.defaultValue) ? options.defaultValue : value;
  let disabled = options.disabled || "";

  root.setAttribute("role", "slider");
  root.tabIndex = 0;
  const name = options.name ?? options.label;
  if (name) root.setAttribute("aria-label", name);
  root.setAttribute("aria-valuemin", String(min));
  root.setAttribute("aria-valuemax", String(max));

  function paint() {
    const words = format(value);
    root.style.setProperty("--value", String(+clamp(toPos(value), 0, 1).toFixed(4)));
    root.setAttribute("aria-valuenow", String(+value.toFixed(6)));
    root.setAttribute("aria-valuetext", disabled ? `${words}, ${disabled}` : words);
    if (valueEl) valueEl.textContent = disabled || words;
    if (disabled) root.setAttribute("aria-disabled", "true");
    else root.removeAttribute("aria-disabled");
  }
  function setPos(p, done) {
    if (disabled) return;
    const next = quantise(fromPos(clamp(p, 0, 1)));
    if (next === value && !done) return;
    value = next;
    paint();
    onInput?.(value);
    if (done) onChange?.(value);
  }

  let drag = null;
  root.addEventListener("pointerdown", (e) => {
    if (disabled || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, pos: toPos(value), moved: false };
    try {
      root.setPointerCapture?.(e.pointerId);
    } catch {
      // A pointer the browser no longer tracks: the drag still works while it stays over the knob.
    }
    root.dataset.drag = "";
    root.focus({ preventScroll: true });
    e.preventDefault();
  });
  root.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const travel = (drag.y - e.clientY + (e.clientX - drag.x)) / (e.shiftKey ? 1000 : 200);
    drag.moved = true;
    setPos(drag.pos + travel, false);
  });
  const end = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    delete root.dataset.drag;
    if (moved) onChange?.(value);
  };
  root.addEventListener("pointerup", end);
  root.addEventListener("pointercancel", end);
  root.addEventListener("dblclick", () => {
    if (!disabled) setPos(toPos(defaultValue), true);
  });
  root.addEventListener("keydown", (e) => {
    if (disabled) return;
    const p = toPos(value);
    const moves = { ArrowUp: keyStep, ArrowRight: keyStep, ArrowDown: -keyStep, ArrowLeft: -keyStep, PageUp: keyStep * 10, PageDown: -keyStep * 10 };
    if (e.key in moves) setPos(p + moves[e.key] * (e.shiftKey ? 0.1 : 1), true);
    else if (e.key === "Home") setPos(0, true);
    else if (e.key === "End") setPos(1, true);
    else return;
    e.preventDefault();
  });
  paint();

  const controller = {
    get value() {
      return value;
    },
    set(v) {
      if (!Number.isFinite(v)) return;
      value = clamp(v, Math.min(min, max), Math.max(min, max));
      paint();
    },
    reset() {
      setPos(toPos(defaultValue), true);
    },
    disable(reason) {
      disabled = reason || "";
      paint();
    },
  };
  root.auiKnob = controller;
  return controller;
}

// ------------------------------------------------------------------------------------ wave

/** The skin's face on this element: "flat" (Graphite) or "sticker" (Sticker Deck, Pip). */
export function faceOf(element = globalThis.document?.documentElement) {
  if (!element || typeof getComputedStyle !== "function") return "flat";
  return getComputedStyle(element).getPropertyValue("--aui-face").trim() === "sticker" ? "sticker" : "flat";
}

function roundRect(g, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Draws a waveform on a canvas (css/wave.css) in the skin's face, at the device's pixel ratio.
 *   min, max   the peaks: two arrays of -1..1, one pair per column of the source
 *   region     [a, b] (0-1): the chosen part; Graphite fills it, Sticker Deck outlines it
 *   progress   0-1: how much has played, when there is no region
 *   playhead   0-1, or null: a line where it is playing now
 *   marks      [0-1, …]: ticks along the top
 *   normalise  true (default): scale the peaks so a quiet sample still reads
 * Colours come from the tokens on the canvas, so a data-track ancestor gives its track's colours.
 */
export function drawWave(canvas, { min = [], max = [], region = null, progress = 0, playhead = null, marks = [], normalise = true } = {}) {
  if (!canvas?.getContext || typeof getComputedStyle !== "function") return;
  const dpr = globalThis.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, h);
  const cs = getComputedStyle(canvas);
  const t = (name) => cs.getPropertyValue(`--aui-${name}`).trim();
  const trk = cs.getPropertyValue("--trk").trim();
  const sticker = t("face") === "sticker";

  const n = Math.min(min.length, max.length);
  let k = 0.95;
  if (normalise && n) {
    let peak = 1e-3;
    for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(max[i]), Math.abs(min[i]));
    k = 0.95 / peak;
  }
  const columns = [];
  for (let x = 0; x < w; x++) {
    if (!n) break;
    const i0 = Math.floor((x / w) * n);
    const i1 = Math.max(i0 + 1, Math.floor(((x + 1) / w) * n));
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = i0; i < Math.min(i1, n); i++) {
      hi = Math.max(hi, max[i]);
      lo = Math.min(lo, min[i]);
    }
    const top = Math.round(((1 - hi * k) * h) / 2);
    const bot = Math.round(((1 - lo * k) * h) / 2);
    columns.push([top, Math.max(1, bot - top)]);
  }
  const X = (f) => Math.round(clamp(f, 0, 1) * w);
  const wave = (from, to, colour) => {
    g.fillStyle = colour;
    for (let x = from; x < Math.min(to, columns.length); x++) g.fillRect(x, columns[x][0], 1, columns[x][1]);
  };

  const [ra, rb] = Array.isArray(region) ? [X(Math.min(region[0], region[1])), X(Math.max(region[0], region[1]))] : [0, 0];
  const hasRegion = Array.isArray(region) && rb > ra;

  if (!n) {
    g.fillStyle = t("text-3");
    g.fillRect(0, Math.floor(h / 2), w, 1);
  } else if (sticker) {
    if (hasRegion) {
      // Not chosen: hatched, the waveform quiet. Chosen: a rounded tint with an ink outline.
      g.save();
      g.beginPath();
      g.rect(0, 0, ra, h);
      g.rect(rb, 0, w - rb, h);
      g.clip();
      g.strokeStyle = t("border-subtle");
      g.lineWidth = 1;
      g.beginPath();
      for (let x = -h; x < w; x += 6) {
        g.moveTo(x + 0.5, h);
        g.lineTo(x + h + 0.5, 0);
      }
      g.stroke();
      g.restore();
      wave(0, ra, t("text-3"));
      wave(rb, w, t("text-3"));
      const line = parseFloat(t("line-control")) || 1.5;
      roundRect(g, ra + line / 2, line / 2, rb - ra - line, h - line, Math.min(10, h / 4));
      g.fillStyle = trk ? cs.getPropertyValue("--trk-tint").trim() : t("accent-tint");
      g.fill();
      wave(ra, rb, trk ? cs.getPropertyValue("--trk-line").trim() : t("arc"));
      g.lineWidth = line;
      g.strokeStyle = t("outline");
      g.stroke();
    } else {
      const p = X(progress);
      wave(0, p, trk || t("arc"));
      wave(p, w, t("text-2"));
    }
  } else {
    // Graphite: the chosen (or played) part is a solid block with an ink waveform.
    const [a, b] = hasRegion ? [ra, rb] : [0, X(progress)];
    wave(0, a, t("text-3"));
    if (b > a) {
      g.fillStyle = trk || t("arc");
      g.fillRect(a, 0, b - a, h);
      wave(a, b, trk ? t("on-track") : t("on-arc"));
    }
    wave(b, w, hasRegion ? t("text-3") : t("text-2"));
    if (hasRegion) {
      g.fillStyle = t("outline");
      g.fillRect(a, 0, 2, h);
      g.fillRect(Math.max(a, b - 2), 0, 2, h);
    }
  }

  if (marks?.length) {
    g.fillStyle = t("text-2");
    for (const m of marks) if (Number.isFinite(m)) g.fillRect(Math.min(w - 2, X(m)), 0, 2, 6);
  }
  if (playhead !== null && playhead !== undefined && Number.isFinite(playhead)) {
    const x = Math.min(w - 2, X(playhead));
    g.fillStyle = t("bg");
    g.fillRect(x - 1, 0, 4, h);
    g.fillStyle = t("playhead");
    g.fillRect(x, 0, 2, h);
  }
}

// ------------------------------------------------------------------------------------ look menu

/** The Look menu's words; an app may pass its own. */
export const LOOK_WORDS = Object.freeze({
  look: "Look",
  skin: "Skin",
  mode: "Colour mode",
  tint: "Temperature",
  contrast: "Contrast",
  values: Object.freeze({
    mode: Object.freeze({ system: "Auto", light: "Light", dark: "Dark" }),
    tint: Object.freeze({ neutral: "Neutral", cool: "Cool", warm: "Warm" }),
    contrast: Object.freeze({ system: "Follow system", standard: "Standard", more: "More" }),
  }),
});

let menuCount = 0;

/**
 * Makes a button the Look menu's: it reads "Look: <skin>", and opens a menu of the skins, the
 * colour mode, the temperature (for a skin that has one) and the contrast. A choice is applied
 * to <html> at once and kept under key (the same key an app's settings page uses, so both stay
 * in step). Another window's choice (the storage event) and any other change to <html> update it.
 *   key       the localStorage key the app keeps its appearance under
 *   themes    the skins to offer (default THEMES)
 *   words     LOOK_WORDS, or the app's own
 *   onChange(settings), onError(error)
 * Returns { close(), destroy() }.
 */
export function mountLook(button, { key, themes = THEMES, words = LOOK_WORDS, onChange, onError } = {}) {
  const doc = button?.ownerDocument;
  if (!doc) return { close() {}, destroy() {} };
  const root = doc.documentElement;
  const id = `aui-look-${++menuCount}`;
  const menu = doc.createElement("div");
  menu.className = "aui-menu";
  menu.id = id;
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", words.look);
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", id);

  const current = () => ({
    theme: root.getAttribute("data-theme") || SETTINGS.theme[0],
    mode: root.getAttribute("data-mode") || "system",
    tint: root.getAttribute("data-tint") || "neutral",
    contrast: root.getAttribute("data-contrast") || "system",
  });
  const skinName = (theme) => themes.find((s) => s.id === theme)?.name ?? theme;
  const label = () => {
    button.textContent = `${words.look}: ${skinName(current().theme)}`;
  };

  function group(name, heading, options, chosen) {
    const box = doc.createElement("div");
    box.className = "aui-menu__group";
    box.setAttribute("role", "group");
    const head = doc.createElement("div");
    head.className = "aui-menu__head";
    head.id = `${id}-${name}`;
    head.textContent = heading;
    box.setAttribute("aria-labelledby", head.id);
    box.append(head);
    for (const [value, text] of options) {
      const item = doc.createElement("button");
      item.type = "button";
      item.className = "aui-menu__item";
      item.setAttribute("role", "menuitemradio");
      item.setAttribute("aria-checked", String(value === chosen));
      item.tabIndex = -1;
      item.dataset.look = name;
      item.dataset.value = value;
      item.textContent = text;
      box.append(item);
    }
    return box;
  }
  function render() {
    const now = current();
    const sep = () => {
      const s = doc.createElement("div");
      s.className = "aui-menu__sep";
      s.setAttribute("role", "separator");
      return s;
    };
    const parts = [
      group("theme", words.skin, themes.map((s) => [s.id, s.name]), now.theme),
      sep(),
      group("mode", words.mode, SETTINGS.mode.map((v) => [v, words.values.mode[v] ?? v]), now.mode),
    ];
    if (themes.find((s) => s.id === now.theme)?.tints) parts.push(sep(), group("tint", words.tint, SETTINGS.tint.map((v) => [v, words.values.tint[v] ?? v]), now.tint));
    parts.push(sep(), group("contrast", words.contrast, SETTINGS.contrast.map((v) => [v, words.values.contrast[v] ?? v]), now.contrast));
    menu.replaceChildren(...parts);
  }
  const items = () => [...menu.querySelectorAll(".aui-menu__item")];

  function place() {
    const r = button.getBoundingClientRect();
    const view = doc.defaultView;
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    const left = clamp(r.right - mw, 8, Math.max(8, view.innerWidth - mw - 8));
    const below = r.bottom + 4;
    const top = below + mh > view.innerHeight - 8 && r.top - mh - 4 > 8 ? r.top - mh - 4 : below;
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
  }
  const outside = (e) => {
    if (!menu.contains(e.target) && !button.contains(e.target)) close();
  };
  function open() {
    render();
    if (!menu.isConnected) doc.body.append(menu);
    menu.dataset.open = "";
    button.setAttribute("aria-expanded", "true");
    place();
    (items().find((i) => i.getAttribute("aria-checked") === "true") ?? items()[0])?.focus();
    doc.addEventListener("pointerdown", outside, true);
  }
  function close(refocus) {
    if (!("open" in menu.dataset)) return;
    delete menu.dataset.open;
    button.setAttribute("aria-expanded", "false");
    doc.removeEventListener("pointerdown", outside, true);
    if (refocus) button.focus();
  }
  function choose(item) {
    const settings = { ...load(key, { onError }), [item.dataset.look]: item.dataset.value };
    apply(settings, { onError });
    save(key, settings, { onError });
    const keep = [item.dataset.look, item.dataset.value];
    render();
    label();
    menu.querySelector(`[data-look="${keep[0]}"][data-value="${keep[1]}"]`)?.focus();
    onChange?.(settings);
  }

  button.addEventListener("click", () => ("open" in menu.dataset ? close(false) : open()));
  menu.addEventListener("click", (e) => {
    const item = e.target.closest?.(".aui-menu__item");
    if (item && item.getAttribute("aria-disabled") !== "true") choose(item);
  });
  menu.addEventListener("keydown", (e) => {
    const list = items();
    const at = list.indexOf(doc.activeElement);
    const go = (i) => list[(i + list.length) % list.length]?.focus();
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Escape") close(true);
    else if (e.key === "Tab") close(false);
    else return;
    if (e.key !== "Tab") e.preventDefault();
  });
  const onStorage = (e) => {
    if (e.key === key) apply(load(key, { onError }), { onError });
  };
  doc.defaultView?.addEventListener("storage", onStorage);
  const unwatch = watch(() => {
    label();
    if ("open" in menu.dataset) {
      const focused = doc.activeElement;
      const keep = focused?.dataset ? [focused.dataset.look, focused.dataset.value] : null;
      render();
      if (keep) menu.querySelector(`[data-look="${keep[0]}"][data-value="${keep[1]}"]`)?.focus();
    }
  });
  label();
  return {
    close: () => close(false),
    destroy() {
      close(false);
      unwatch();
      doc.defaultView?.removeEventListener("storage", onStorage);
      menu.remove();
    },
  };
}
