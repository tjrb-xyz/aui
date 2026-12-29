// SPDX-License-Identifier: MIT
// The look before the first paint, so the window never flashes in another skin. As in mazika, a
// computer starts in Graphite and a phone or a tablet in Sticker Deck, until a person picks one.
globalThis.shellLook = "audio-shell.appearance.v1";
{
  const theme = matchMedia("(pointer: coarse)").matches ? "mazika" : "graphite";
  const onError = (e) => console.error(e.sentence, e.cause ?? "");
  auiAppearance.apply({ theme, ...auiAppearance.load(shellLook, { onError }) }, { onError });
}
