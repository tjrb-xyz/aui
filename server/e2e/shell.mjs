// SPDX-License-Identifier: MIT
// The shell in a browser, against the real audio-shelld (cargo build first) and two stand-in apps:
// one built on sdk/js, one that refuses to be framed. Run: node server/e2e/shell.mjs
// Needs Playwright, as the kit's browser tests do.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = createRequire(import.meta.url)("playwright");
const SDK = readFileSync(join(root, "sdk", "js", "audio-shell.mjs"), "utf8");

/** An app: its description, and a page that writes down what the shell sends it. */
async function standIn(id, name, frameable) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/.well-known/audio-shell-app") {
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ contract: 1, id, name, version: "1.2", summary: `${name}, a stand-in.`, views: [{ id: "main", name: `${name} view`, url: "/view" }, { id: "side", url: "/side", width: 340 }] }));
    }
    if (path === "/sdk.mjs") {
      res.setHeader("content-type", "text/javascript");
      return res.end(SDK);
    }
    if (path !== "/view") {
      res.statusCode = 404;
      return res.end();
    }
    res.setHeader("content-type", "text/html");
    res.setHeader("content-security-policy", `frame-ancestors ${frameable ? "http://127.0.0.1:*" : "'none'"}`);
    res.end(`<!doctype html><button id="n" onclick="this.textContent++">0</button><pre id="got"></pre><script type="module">
      import { connectShell } from "/sdk.mjs";
      connectShell({ app: "${id}", view: "main", onTokens: (m) => { got.textContent = JSON.stringify(m); } });
    </script>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { server, at: `127.0.0.1:${server.address().port}` };
}

const home = mkdtempSync(join(tmpdir(), "audio-shell-e2e-"));
const open = await standIn("xyz.test.open", "Open", true);
const shut = await standIn("xyz.test.shut", "Shut", false);
const shell = spawn(join(root, "server", "target", "debug", "audio-shelld"), ["--port", "0", "--home", home], { stdio: ["ignore", "pipe", "inherit"] });
let browser;
try {
  const link = await new Promise((resolve, reject) => {
    let out = "";
    shell.stdout.on("data", (d) => (out += d) && out.includes("\n") && resolve(out.match(/http:\S+/)[0]));
    shell.on("exit", (code) => reject(new Error(`audio-shelld ended with ${code}`)));
  });
  browser = await chromium.launch();
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Without the link's token, the page says how to get in.
  await page.goto(new URL("/", link).href);
  await page.getByRole("alert").filter({ hasText: "with the link it printed" }).waitFor();

  await page.goto("about:blank");
  await page.goto(link);
  await page.getByText("No apps yet.").waitFor();
  assert.equal(new URL(page.url()).hash, "", "the token leaves the address bar");

  // Fluent puts invisible direction marks around each value it fills in.
  const words = (s) => new RegExp(s.replace(/\{(.+?)\}/g, "\\u2068?$1\\u2069?"));
  const ready = (n, all) => page.getByText(words(`{${n}} of {${all}} ready`)).waitFor();
  const connect = async (at) => {
    await page.getByLabel("The app's address").fill(at);
    await page.getByRole("button", { name: "Connect", exact: true }).click();
  };
  await connect("127.0.0.1:1");
  await page.getByRole("alert").filter({ hasText: "Nothing answered" }).waitFor();
  await connect(open.at);
  await ready(1, 1);
  await connect(shut.at);
  await ready(2, 2);
  assert.equal(await page.locator("#rail button").count(), 2, "a view with a width has no place in the rail");

  // The app gets the look, and each change of it.
  const rail = (name) => page.locator("#rail").getByRole("button", { name });
  await rail("Open view").click();
  const app = page.frameLocator('iframe[title="Open: Open view"]');
  await app.locator("#got", { hasText: '"theme":"graphite"' }).waitFor();
  await page.getByRole("button", { name: /^Look/ }).click();
  await page.getByRole("menuitemradio", { name: "Pip" }).click();
  await app.locator("#got", { hasText: '"theme":"pip"' }).waitFor();
  await page.keyboard.press("Escape");

  // It stays loaded behind another view.
  await app.locator("#n").click();
  await rail("Shut view").click();
  await page.getByRole("alert").filter({ hasText: words("{Shut} hasn't answered in this window") }).waitFor({ timeout: 15000 });
  await rail("Open view").click();
  assert.equal(await page.getByRole("alert").count(), 0, "one app's problem stays with it");
  assert.equal(await app.locator("#n").textContent(), "1");

  // An app that stops is shown as away, and can be removed.
  shut.server.closeAllConnections();
  await new Promise((r) => shut.server.close(r));
  await page.getByRole("button", { name: "Apps" }).click();
  await ready(1, 2);
  await page.getByRole("button", { name: "Remove: Shut" }).click();
  await ready(1, 1);
  assert.deepEqual(errors, []);
  console.log("ok: the shell in a browser");
} finally {
  await browser?.close();
  shell.kill();
  open.server.closeAllConnections();
  open.server.close();
  shut.server.close();
  rmSync(home, { recursive: true, force: true });
}
