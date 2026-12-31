// SPDX-License-Identifier: MIT
// An app's side of audio-shell, for a page the shell shows (sdk/CONTRACT.md). No dependencies.

/** The window or the plugin aui's toolbox made, when this page is in one: { kind: "app" | "plugin", sound,
    token, send, listen }. Null in the shell and in a browser. */
export function nativeWindow(win = globalThis.window) {
  return win?.audioShell?.contract === 1 ? win.audioShell : null;
}

/** The origin that framed this page, or null when it stands on its own. */
export function hostOrigin(win = globalThis.window) {
  if (!win || win.parent === win) return null;
  const listed = win.location.ancestorOrigins?.[0];
  if (listed && listed !== "null") return listed;
  try {
    return win.document.referrer ? new URL(win.document.referrer).origin : null;
  } catch {
    return null; // a referrer that is no address names no host
  }
}

/**
 * Says this view is ready and listens to the shell.
 *   app       the app's id, as in its description
 *   view      the view's id
 *   onTokens  the look: give it to auiAppearance.applyHostTokens
 *   onMessage any other message, as { type, … }
 * Returns { send(message), close() }, or null when the page is in no host. In a native window it is the
 * same: the window is the host.
 *
 * Who may frame the page is the server's to say, with Content-Security-Policy: frame-ancestors.
 */
export function connectShell({ app, view, onTokens, onMessage, win = globalThis.window }) {
  const give = (m) => (m.type === "ui.tokens" ? onTokens?.(m) : onMessage?.(m));
  const native = nativeWindow(win);
  if (native) {
    const close = native.listen(give);
    native.send({ type: "app.ready", app, contract: 1, view });
    return { send: native.send, close };
  }
  const origin = hostOrigin(win);
  if (!origin) return null;
  const hear = (e) => {
    if (e.source === win.parent && e.origin === origin && typeof e.data?.type === "string") give(e.data);
  };
  win.addEventListener("message", hear);
  const send = (message) => win.parent.postMessage(message, origin);
  send({ type: "app.ready", app, contract: 1, view });
  return { send, close: () => win.removeEventListener("message", hear) };
}
