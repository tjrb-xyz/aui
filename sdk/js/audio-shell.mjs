// SPDX-License-Identifier: MIT
// An app's side of audio-shell, for a page the shell shows (sdk/CONTRACT.md). No dependencies.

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
 * Returns { send(message), close() }, or null when no host framed the page.
 *
 * Who may frame the page is the server's to say, with Content-Security-Policy: frame-ancestors.
 */
export function connectShell({ app, view, onTokens, onMessage, win = globalThis.window }) {
  const origin = hostOrigin(win);
  if (!origin) return null;
  const hear = (e) => {
    if (e.source !== win.parent || e.origin !== origin || typeof e.data?.type !== "string") return;
    if (e.data.type === "ui.tokens") onTokens?.(e.data);
    else onMessage?.(e.data);
  };
  win.addEventListener("message", hear);
  const send = (message) => win.parent.postMessage(message, origin);
  send({ type: "app.ready", app, contract: 1, view });
  return { send, close: () => win.removeEventListener("message", hear) };
}
