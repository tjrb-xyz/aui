// SPDX-License-Identifier: MIT
// Runs in the app's page before its own scripts, in a window or a plugin the toolbox made. It gives the
// page `window.audioShell`, the same contract as audio-shell's frame (sdk/CONTRACT.md §4), and sends the
// page's own sound to the plugin's track. AT is filled in by Page.cpp.
(() => {
  "use strict";
  const AT = __AT__;
  // A page of another site can end up in this window. It gets nothing.
  if (!location.href.startsWith(AT.origin + "/") || window.audioShell || !window.__JUCE__?.backend) return;
  const backend = window.__JUCE__.backend;
  // The key stays in here: a frame from another site can reach the native side's door, but can't open it.
  const send = (m) => backend.emitEvent("page", { key: AT.key, m });
  const ears = new Set();
  const said = new Map(); // the last message of each type, for a listener that comes later
  backend.addEventListener("host", (m) => {
    if (typeof m?.type !== "string") return;
    if (m.type.startsWith("host.")) said.set(m.type, m);
    for (const hear of [...ears]) hear(m);
  });
  Object.defineProperty(window, "audioShell", {
    value: Object.freeze({
      contract: 1,
      kind: AT.kind, // "app" or "plugin"
      sound: AT.sound, // the app's own sound is in here, and answers app.sound
      token: AT.token || null,
      send,
      listen(hear) {
        ears.add(hear);
        for (const m of said.values()) hear(m);
        return () => ears.delete(hear);
      },
    }),
  });

  // A link to another site opens in the person's browser: this window has no way back.
  addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!a || e.defaultPrevented || a.hasAttribute("download") || !/^https?:$/.test(a.protocol)) return;
    if (a.origin === location.origin && a.target !== "_blank") return;
    e.preventDefault();
    send({ type: "page.open", url: a.href });
  });

  // A download has nowhere to go here either: the bytes go to the window, which asks where to keep them.
  // A page's policy may not let it fetch its own blob: and data: addresses, so those are read directly.
  const MOST = 256 * 1024 * 1024;
  const blobs = new Map();
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (of) => {
    const url = createObjectURL.call(URL, of);
    if (of instanceof Blob) blobs.set(url, of);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    blobs.delete(url);
    revokeObjectURL.call(URL, url);
  };
  const inline = (url) => {
    const at = url.indexOf(",");
    const text = decodeURIComponent(url.slice(at + 1));
    return /;base64$/i.test(url.slice(0, at)) ? Uint8Array.from(atob(text), (c) => c.charCodeAt(0)) : new TextEncoder().encode(text);
  };
  const saves = (a) => a.hasAttribute("download") && /^(blob|data|https?):$/.test(a.protocol);
  async function save(a) {
    let name = a.download, from = blobs.get(a.href); // now: the page may let go of it at once
    if (a.protocol === "data:") from = new Blob([inline(a.href)]);
    if (!from) {
      const answer = await fetch(a.href);
      if (!answer.ok) throw new Error(`${a.href} answered ${answer.status}`);
      name ||= /filename="?([^";]+)"?/.exec(answer.headers.get("content-disposition") ?? "")?.[1] || a.pathname.split("/").at(-1);
      from = await answer.blob();
    }
    if (from.size > MOST) throw new Error("it is larger than 256 MB. Open the app in a browser to save it");
    const bytes = new Uint8Array(await from.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 32768));
    send({ type: "page.save", name: name || "download", data: btoa(s) });
  }
  const saving = (a) => save(a).catch((e) => send({ type: "page.problem", text: `${a.download || "The file"} wasn't saved: ${e.message}.` }));
  addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href][download]") : null;
    if (!a || e.defaultPrevented || !saves(a)) return;
    e.preventDefault();
    saving(a);
  });
  // A link a script makes and clicks is never in the page, so no listener hears it.
  const click = HTMLElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.isConnected && saves(this)) saving(this);
    else click.call(this);
  };

  if (AT.capture) capture();

  // In a DAW the page's own sound belongs on the plugin's track, not on the computer's output. Web Audio
  // graphs end in a tap instead of the speakers, and <audio> and <video> go through a graph of their own.
  // Frames from other sites (a video service's player) can't be reached, and play as they always do.
  function capture() {
    const Context = window.AudioContext;
    if (!Context) return;
    const FRAMES = 2048;
    const taps = new WeakMap();
    const connect = AudioNode.prototype.connect;
    const bytes = new Uint8Array(FRAMES * 4);
    const pcm = new Int16Array(bytes.buffer);
    let quiet = 0;
    const tapOf = (ctx) => {
      let tap = taps.get(ctx);
      if (tap) return tap;
      // A worklet needs a module from an address the page's policy allows, which an app may not grant.
      tap = ctx.createScriptProcessor(FRAMES, 2, 2);
      tap.onaudioprocess = (e) => {
        const l = e.inputBuffer.getChannelData(0), r = e.inputBuffer.getChannelData(1);
        let loud = false;
        for (let i = 0; i < FRAMES; i++) {
          if (l[i] !== 0 || r[i] !== 0) loud = true;
          pcm[2 * i] = Math.max(-1, Math.min(1, l[i])) * 32767;
          pcm[2 * i + 1] = Math.max(-1, Math.min(1, r[i])) * 32767;
        }
        // A little silence goes along, so a tail ends as it should. Then nothing is sent.
        quiet = loud ? 0 : quiet + 1;
        if (quiet > 4) return;
        let s = "";
        for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
        send({ type: "page.sound", rate: ctx.sampleRate, pcm: btoa(s) });
      };
      connect.call(tap, ctx.destination); // it leaves its output silent; a graph with no end isn't run
      taps.set(ctx, tap);
      return tap;
    };
    AudioNode.prototype.connect = function (to, ...rest) {
      const live = to === this.context.destination && !(this.context instanceof OfflineAudioContext);
      if (!live) return connect.call(this, to, ...rest);
      connect.call(this, tapOf(this.context), rest[0] ?? 0);
      return to;
    };
    let own = null;
    const routed = new WeakSet();
    const route = (el) => {
      if (routed.has(el)) return;
      // The sound of another site's file is silent in a graph, so that one plays as it always does.
      const src = el.currentSrc || el.src;
      if (src && !src.startsWith("blob:") && new URL(src, location.href).origin !== location.origin) return;
      own ??= new Context();
      try {
        connect.call(own.createMediaElementSource(el), tapOf(own));
        routed.add(el);
      } catch (e) {
        routed.add(el); // it has a graph already, which the page made
      }
    };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      route(this);
      own?.resume();
      return play.call(this);
    };
    document.addEventListener("play", (e) => {
      if (e.target instanceof HTMLMediaElement) {
        route(e.target);
        own?.resume();
      }
    }, true);
  }
})();
