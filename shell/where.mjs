// SPDX-License-Identifier: MIT
// Which server an app is on, in a word for its tab. Pure.

/** Whether a page's or an app's host is the computer the browser runs on. */
export const isHere = (host) => host === "localhost" || host === "[::1]" || /^127(\.\d+){3}$/.test(host);

/** A server's name from its address: `studio` for studio.tail1234.ts.net and studio.local. */
export function serverName(host) {
  const h = host.toLowerCase().replace(/\.$/, "");
  return /^[^.]+(\.[^.]+\.ts\.net|\.local)$/.test(h) ? h.split(".")[0] : h.replace(/^www\./, "");
}

/**
 * Where an app is, seen from this page:
 *   server   null on this computer, otherwise the server's name
 *   reach    false for an app that only the shell's own computer can open: its address is a
 *            loopback one, and the page is open on another device
 */
export function where(url, pageHost) {
  const host = new URL(url).hostname;
  if (!isHere(host)) return { server: serverName(host), reach: true };
  return isHere(pageHost) ? { server: null, reach: true } : { server: serverName(pageHost), reach: false };
}
