// SPDX-License-Identifier: MIT
// The look before the first paint, so the window never flashes in another skin. As in mazika, a
// computer starts in Graphite and a phone or a tablet in Sticker Deck, until a person picks one.
globalThis.shellLook = "audio-shell.appearance.v1";
{
  const theme = matchMedia("(pointer: coarse)").matches ? "mazika" : "graphite";
  const onError = (e) => console.error(e.sentence, e.cause ?? "");
  auiAppearance.apply({ theme, ...auiAppearance.load(shellLook, { onError }) }, { onError });
}

// Where the app bar stands, and if it is folded to its icons, before the first paint too. Kept in this
// browser. Until a person picks, it stands at the left, and at the bottom of a narrow window.
globalThis.shellDock = {
  KEY: "audio-shell.dock.v1",
  SIDES: ["left", "right", "bottom"],
  narrow: matchMedia("(max-width: 760px)"),
  saved: {},
  now() {
    return { side: this.saved.side ?? (this.narrow.matches ? "bottom" : "left"), folded: this.saved.folded ?? false };
  },
  apply() {
    const { side, folded } = this.now();
    document.documentElement.dataset.dock = side;
    document.documentElement.toggleAttribute("data-dock-folded", folded);
  },
  set(change) {
    Object.assign(this.saved, change);
    this.apply();
    localStorage.setItem(this.KEY, JSON.stringify(this.saved));
  },
  load() {
    try {
      const { side, folded } = JSON.parse(localStorage.getItem(this.KEY) ?? "{}");
      if (this.SIDES.includes(side)) this.saved.side = side;
      if (typeof folded === "boolean") this.saved.folded = folded;
    } catch (e) {
      console.error("The app bar's saved place could not be read, so it stands at its first one.", e);
    }
    this.apply();
    this.narrow.addEventListener("change", () => this.apply());
  },
};
shellDock.load();
