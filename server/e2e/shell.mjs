// SPDX-License-Identifier: MIT
// The shell in a browser, against the real audio-shelld (cargo build first), the toolbox's example as a
// package it runs, and stand-ins: an app built on sdk/js, one that refuses to be framed, a daemon, and an app whose setup waits and that
// controls a daemon, as dsper does sadaf. Run: node server/e2e/shell.mjs
// Needs Playwright, as the kit's browser tests do.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makePackage } from "../../toolbox/build.mjs";
import { load } from "../../toolbox/manifest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { chromium } = createRequire(import.meta.url)("playwright");
const SDK = readFileSync(join(root, "sdk", "js", "audio-shell.mjs"), "utf8");

/** An app: its description, and a page that writes down what the shell sends it. */
async function standIn(id, name, frameable, more = {}) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://x").pathname;
    if (path === "/.well-known/audio-shell-app") {
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ contract: 1, id, name, version: "1.2", summary: `${name}, a stand-in.`, views: [{ id: "main", name: `${name} view`, url: "/view" }, { id: "side", name: `${name} panel`, url: "/view?side", width: 340 }], ...more }));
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
const daemonSays = { kind: "daemon", provides: ["io"], status: { state: "warning", text: "No speakers yet." } };
const daemon = await standIn("xyz.test.daemon", "Daemon", true, daemonSays);
const twin = await standIn("xyz.test.open", "Open", true);
const first = await standIn("xyz.test.first", "First", true, {
  views: [{ id: "main", name: "First view", url: "/view" }, { id: "setup", name: "First setup", url: "/view?setup" }, { id: "side", name: "First panel", url: "/view?side", width: 340 }],
  daemons: [{ id: "driver", name: "Driver", provides: ["io"], status: { state: "off", text: "Not installed." }, views: ["side", "setup"] }],
  setup: { needed: true, view: "setup" },
});
mkdirSync(join(home, "engine"));
writeFileSync(join(home, "engine", "engine.json"), JSON.stringify({ port: 1 })); // nobody answers there
// The toolbox's example, packaged at a port that is free here.
const beepPort = await new Promise((r) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => r(port));
  });
});
execFileSync(process.execPath, [join(root, "toolbox/example/prepare.mjs")]);
const example = join(root, "toolbox/example");
const beep = load(example).app;
beep.server.port = beepPort;
// Its server asks for no token. This is here to see who is given one.
beep.server.token_file = "{data}/beep/token";
const data = join(home, "data");
mkdirSync(join(data, "beep"), { recursive: true });
writeFileSync(join(data, "beep", "token"), "beep's own\n");

const shell = spawn(join(root, "server", "target", "debug", "audio-shelld"), ["--port", "0", "--home", home, "--no-engine", "--engine-home", join(home, "engine"), "--dsper", first.at, "--packages", join(home, "shelf")],
  { stdio: ["ignore", "pipe", "inherit"], env: { ...process.env, XDG_DATA_HOME: data } });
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
  await page.addInitScript(() => addEventListener("message", (e) => {
    if (e.data?.type === "app.token") globalThis.givenToken = e.data.token;
  }));

  // Without the link's token, the page says how to get in.
  await page.goto(new URL("/", link).href);
  await page.getByRole("alert").filter({ hasText: "with the link it printed" }).waitFor();

  await page.goto("about:blank");
  await page.goto(link);
  // The first run: the app at dsper's address is connected, and its waiting setup is in front.
  const bar = page.getByRole("navigation", { name: "Daemons" });
  await page.frameLocator('iframe[title="First: First setup"]').locator("#got", { hasText: '"theme"' }).waitFor();
  const driver = bar.getByRole("button", { name: "Driver" });
  assert.match(await driver.textContent(), /Off/);
  await driver.click();
  await page.getByRole("dialog", { name: "Driver" }).getByText("Not installed.").waitFor();
  await page.getByRole("dialog", { name: "Driver" }).getByText(/Controlled by/).waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Close/ }).click();
  assert.equal(await page.locator("#tabs [data-key]").count(), 1, "the setup's tab closes, the app's stays");
  // audio-engine stands there too, minded by the shell.
  await bar.getByRole("button", { name: "audio-engine" }).click();
  await page.getByRole("dialog", { name: "audio-engine" }).getByText("Not running.").waitFor();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Remove: First" }).click();
  await page.getByText("No apps yet.").waitFor();
  assert.equal(await driver.count(), 0);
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
  assert.equal(await page.locator("#tabs button").count(), 2, "a view with a width has no tab");

  // The app gets the look, and each change of it.
  const tab = (name) => page.locator("#tabs").getByRole("button", { name });
  assert.match(await tab("Open view").textContent(), /On this computer/, "a local tab says so to a screen reader");
  assert.equal(await tab("Open view").locator('.aui-nav__meta [data-icon="desktop"]').count(), 1, "and shows it");
  await tab("Open view").click();
  const app = page.frameLocator('iframe[title="Open: Open view"]');
  await app.locator("#got", { hasText: '"theme":"graphite"' }).waitFor();
  await page.getByRole("button", { name: /^Look/ }).click();
  await page.getByRole("menuitemradio", { name: "Pip" }).click();
  await app.locator("#got", { hasText: '"theme":"pip"' }).waitFor();
  await page.keyboard.press("Escape");

  // It stays loaded behind another view, and while the app bar moves and folds.
  await app.locator("#n").click();
  const dock = page.getByRole("complementary", { name: "App bar" });
  const { width, height } = page.viewportSize();
  assert.equal((await dock.boundingBox()).x, 0, "at the left until a person picks");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("radio", { name: "Right" }).click();
  let box = await dock.boundingBox();
  assert.equal(box.x + box.width, width);
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getByRole("radio", { name: "Bottom" }).getAttribute("aria-checked"), "true");
  box = await dock.boundingBox();
  assert.equal(box.y + box.height, height);
  await page.getByRole("radio", { name: "Left" }).click();
  await page.keyboard.press("Escape");
  const wide = (await dock.boundingBox()).width;
  await page.getByRole("button", { name: "Collapse the app bar" }).click();
  assert.ok((await dock.boundingBox()).width < wide / 2);
  assert.match(await tab("Open view").textContent(), /On this computer/, "folded, it still says where it is");
  assert.equal(await app.locator("#n").textContent(), "1", "the app was not loaded again");
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("audio-shell.dock.v1"))), { side: "left", folded: true });
  await page.getByRole("button", { name: "Expand the app bar" }).click();
  await tab("Shut view").click();
  await page.getByRole("alert").filter({ hasText: words("{Shut} hasn't answered in this window") }).waitFor({ timeout: 15000 });
  await tab("Open view").click();
  assert.equal(await page.getByRole("alert").count(), 0, "one app's problem stays with it");
  assert.equal(await app.locator("#n").textContent(), "1");

  // A daemon has no tab. It stands in the top bar, and its menu holds its state and its panel.
  await page.getByRole("button", { name: "Add an app" }).click();
  await connect(daemon.at);
  await ready(3, 3);
  assert.equal(await page.locator("#tabs button").count(), 2);
  const item = page.getByRole("navigation", { name: "Daemons" }).getByRole("button", { name: "Daemon" });
  assert.match(await item.textContent(), /Needs attention/);
  await item.click();
  const menu = page.getByRole("dialog", { name: "Daemon" });
  await menu.getByText("No speakers yet.").waitFor();
  await menu.frameLocator("iframe").locator("#got", { hasText: '"theme":"pip"' }).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await menu.isVisible(), false);
  assert.ok(await item.evaluate((n) => n === document.activeElement), "the focus goes back to its item");
  // Its full view opens as a tab, which closes again. A click in an app closes the menu.
  await item.click();
  await menu.getByRole("button", { name: words("Open {Daemon view}") }).click();
  await page.frameLocator('iframe[title="Daemon: Daemon view"]').locator("#got", { hasText: '"theme":"pip"' }).waitFor();
  await item.click();
  await page.frameLocator('iframe[title="Daemon: Daemon view"]').locator("#n").click();
  await menu.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: words("Close {Daemon: Daemon view}") }).click();
  assert.equal(await page.locator("#tabs button").count(), 2);
  // Its state is asked again by itself.
  daemonSays.status = { state: "off", text: "Resting." };
  await item.getByText("Off").waitFor({ timeout: 15000 });

  // The same app from another address is an entry of its own.
  await connect(twin.at);
  await ready(4, 4);
  assert.equal(await tab("Open view").count(), 2);
  await page.getByRole("button", { name: "Remove: Open" }).nth(1).click();
  await ready(3, 3);
  assert.equal(await tab("Open view").count(), 1);

  // audio-shell came with two packages. Installing the app brings the driver along, and audio-shell runs the app's
  // own server. Nobody connects it.
  const driver2 = { audio_shell: 1, id: "xyz.test.driver", name: "Pipes", version: "0.1.0", summary: "A stand-in driver.", icon: "icon.png", kind: "driver", driver: { files: { BUILD: "audio-shell.json" } } };
  makePackage(driver2, example, join(home, "shelf", driver2.id));
  makePackage({ ...beep, with: [driver2.id, "xyz.test.mac"] }, example, join(home, "shelf", beep.id));
  await page.getByRole("button", { name: "Add an app" }).click();
  const shelf = page.locator("#packages").getByRole("listitem");
  await shelf.filter({ hasText: words("Comes with {Pipes}. Without {xyz.test.mac}") }).getByText("Not installed").waitFor();
  await page.getByRole("button", { name: "Install: Beep" }).click();
  await shelf.filter({ hasText: "The sound setup puts the driver" }).getByText("Installed", { exact: true }).waitFor();
  assert.equal(await page.getByRole("button", { name: /^Install:/ }).count(), 0, "one press installs both");
  const row = page.locator("#apps").getByRole("listitem").filter({ hasText: "Beep" });
  await row.getByText("Run by audio-shell").waitFor({ timeout: 20000 });
  await row.getByText("Ready").waitFor({ timeout: 20000 });
  await tab("Beep").click();
  const beeps = page.frameLocator('iframe[title="Beep: Beep"]');
  await beeps.getByText("In audio-shell.").waitFor();
  await beeps.locator('html[data-theme="pip"]').waitFor();
  // An app audio-shell runs is given the token of its own server, and nobody else is.
  if (process.platform === "linux") {
    const token = (at) => page.frames().find((f) => f.url().startsWith(`http://${at}/`)).evaluate(() => globalThis.givenToken);
    assert.equal(await token(`127.0.0.1:${beepPort}`), "beep's own");
    assert.equal(await token(open.at), undefined);
  }
  const answers = () => fetch(`http://127.0.0.1:${beepPort}/`).then((r) => r.ok, () => false);
  assert.ok(await answers());
  await page.getByRole("button", { name: "Add an app" }).click();
  await page.getByRole("button", { name: "Stop: Beep" }).click();
  await row.getByText("Not in use").waitFor();
  for (let i = 0; i < 50 && (await answers()); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await answers(), false, "its server is stopped");
  assert.equal(await tab("Beep").count(), 0);
  await page.getByRole("button", { name: "Use: Beep" }).click();
  await row.getByText("Ready").waitFor({ timeout: 20000 });
  assert.ok(await answers());
  // Off this computer again, and still to be had.
  await page.getByRole("button", { name: "Remove: Beep" }).click();
  await page.getByRole("button", { name: "Install: Beep" }).waitFor();
  for (let i = 0; i < 80 && (await answers()); i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await answers(), false, "its server is stopped too");
  await row.waitFor({ state: "detached" });

  // An app that stops is shown as away, and can be removed.
  shut.server.closeAllConnections();
  await new Promise((r) => shut.server.close(r));
  await page.getByRole("button", { name: "Add an app" }).click();
  await ready(2, 3);
  await page.getByRole("button", { name: "Remove: Shut" }).click();
  await ready(2, 2);
  assert.deepEqual(errors, []);
  console.log("ok: the shell in a browser");
} finally {
  await browser?.close();
  shell.kill();
  open.server.closeAllConnections();
  open.server.close();
  shut.server.close();
  for (const x of [daemon, twin, first]) {
    x.server.closeAllConnections();
    x.server.close();
  }
  rmSync(home, { recursive: true, force: true });
}
