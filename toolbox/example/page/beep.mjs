// SPDX-License-Identifier: MIT
import { connectShell, nativeWindow } from "./audio-shell.mjs";

const $ = (id) => document.getElementById(id);
const native = nativeWindow();

const host = connectShell({
  app: "xyz.tjrb.beep",
  view: "main",
  onTokens: ({ theme, mode }) => Object.assign(document.documentElement.dataset, { theme, mode }),
  onMessage(m) {
    if (m.type === "host.context")
      $("track").textContent = [m.app, m.track, m.bpm && `${m.bpm} bpm`, m.playing && "playing"].filter(Boolean).join(", ");
    if (m.type === "app.sound") $("own").textContent = `Beep from the plugin (${m.body.notes})`;
  },
});
$("where").textContent = native ? `In the ${native.kind}.` : host ? "In audio-shell." : "In a browser.";

// The page's own sound, through Web Audio. In a plugin it is heard on the track.
let ctx;
$("page").onclick = () => {
  ctx ??= new AudioContext();
  ctx.resume();
  const tone = new OscillatorNode(ctx, { frequency: 440 });
  const level = new GainNode(ctx, { gain: 0.3 });
  level.gain.setTargetAtTime(0, ctx.currentTime + 0.3, 0.05);
  tone.connect(level).connect(ctx.destination);
  tone.start();
  tone.stop(ctx.currentTime + 1);
};

// The app's own sound, which is in the plugin and in time with the track.
$("own").hidden = !native?.sound;
$("own").onclick = () => host.send({ type: "app.sound", body: { play: 69 } });

// A file to keep, as a web page offers one. In a window or a plugin the toolbox asks where to put it.
$("keep").onclick = () => {
  const rate = 44100, wav = new DataView(new ArrayBuffer(44 + rate));
  const words = [0x52494646, 36 + rate, 0x57415645, 0x666d7420, 16, 0x10001, rate, 2 * rate, 0x100002, 0x64617461, rate];
  words.forEach((w, i) => wav.setUint32(4 * i, w, ![0, 2, 3, 9].includes(i)));
  for (let i = 0; i < rate / 2; i++) wav.setInt16(44 + 2 * i, 9000 * Math.sin((2 * Math.PI * 440 * i) / rate), true);
  const url = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
  Object.assign(document.createElement("a"), { href: url, download: "beep.wav" }).click();
  URL.revokeObjectURL(url);
};
