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
