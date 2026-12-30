// SPDX-License-Identifier: MIT
// The description, what is made of it, and the page's half of the native window. The plugin itself is
// tried by `toolbox/build.mjs … --check`, which needs a compiler and minutes.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

import { describe, formats, machO, makePackage, places, put } from "../build.mjs";
import { load, packaged, read } from "../manifest.mjs";
import { connectShell, nativeWindow } from "../../sdk/js/audio-shell.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const example = join(here, "..", "example");
const words = () => JSON.parse(readFileSync(join(example, "audio-shell.json"), "utf8"));

test("the example's description is right, and so is what ships of it", () => {
  const { app, problems } = load(example);
  assert.deepEqual(problems, []);
  assert.deepEqual(packaged(app).server, { program: "server.mjs", run: ["--port", "{port}", "--files", "{files}"], share: ["--share"], port: 7990 });
  assert.equal("build" in packaged(app).server, false, "how it was built stays at home");
});

test("each mistake is said in a sentence", () => {
  const wrong = (change) => {
    const w = words();
    change(w);
    const { app, problems } = read(w, example);
    assert.equal(app, null);
    return problems.join(" ");
  };
  assert.match(wrong((w) => delete w.id), /^id is missing\. It is /);
  assert.match(wrong((w) => (w.name = 'Be"ep')), /name has to be/);
  assert.match(wrong((w) => (w.name = "Bäep")), /plain ASCII/);
  assert.match(wrong((w) => (w.server.port = 80)), /server\.port has to be a port/);
  assert.match(wrong((w) => (w.server.program = "../../bin/sh")), /server\.program has to be/);
  assert.match(wrong((w) => (w.server.token_file = "/etc/passwd")), /token_file/);
  assert.match(wrong((w) => (w.plugin.code = "beep")), /plugin\.code has to be four letters/);
  assert.match(wrong((w) => (w.plugin.sound = "sound.cpp")), /\.cmake/);
  assert.match(wrong((w) => (w.version = "1.0")), /three numbers/);
  assert.match(wrong((w) => (w.windows = {})), /windows is not a field/);
  assert.match(wrong((w) => (w.server = [])), /server has to be an object/);
});

test("the version comes from the file that has it", () => {
  const dir = mkdtempSync(join(tmpdir(), "toolbox-"));
  try {
    writeFileSync(join(dir, "Cargo.toml"), '[workspace.package]\nversion = "0.4.2"\n');
    assert.equal(read({ ...words(), version: { file: "Cargo.toml" } }, dir).app.version, "0.4.2");
    writeFileSync(join(dir, "package.json"), '{"version": "1.2.3"}');
    assert.equal(read({ ...words(), version: { file: "package.json" } }, dir).app.version, "1.2.3");
    assert.match(read({ ...words(), version: { file: "gone.json" } }, dir).problems[0], /can't be read/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("formats: every one an app and a system have, or the ones asked for", () => {
  const { app } = load(example);
  assert.deepEqual(formats(app, undefined, true), ["shell", "app", "vst3", "au"]);
  assert.deepEqual(formats(app, undefined, false), ["shell", "app", "vst3"]);
  assert.deepEqual(formats({ ...app, plugin: undefined }, undefined, true), ["shell", "app"]);
  assert.deepEqual(formats(app, "vst3, shell", false), ["vst3", "shell"]);
  assert.deepEqual(formats({ ...app, icon: undefined }, undefined, true), ["shell"]);
  assert.throws(() => formats({ ...app, icon: undefined }, "app", true), /no "icon"/);
  assert.throws(() => formats(app, "au", false), /made on a Mac/);
  assert.throws(() => formats(app, "vst2", true), /not a format/);
  assert.throws(() => formats({ ...app, plugin: undefined }, "vst3", true), /no "plugin" part/);
});

test("a package holds the server, its files and its description, and is swapped in whole", () => {
  const dir = mkdtempSync(join(tmpdir(), "toolbox-"));
  try {
    for (const d of ["src", "src/out", "src/ui"]) mkdirSync(join(dir, d));
    writeFileSync(join(dir, "src/out/serve"), "#!/bin/sh\n");
    writeFileSync(join(dir, "src/ui/index.html"), "<p>");
    writeFileSync(join(dir, "src/icon.png"), "png");
    const app = { ...load(example).app, icon: "icon.png" };
    app.server = { ...app.server, program: "out/serve", files: { page: "ui" } };
    const made = join(dir, "made");
    makePackage(app, join(dir, "src"), made);
    assert.equal(statSync(join(made, "bin/serve")).mode & 0o111, 0o111);
    assert.ok(existsSync(join(made, "files/page/index.html")) && existsSync(join(made, "icon.png")));
    assert.equal(JSON.parse(readFileSync(join(made, "audio-shell.json"), "utf8")).server.program, "serve");
    const build = () => JSON.parse(readFileSync(join(made, "audio-shell.json"), "utf8")).build;
    const first = build();
    makePackage(app, join(dir, "src"), made);
    assert.equal(build(), first, "the same files are the same build");
    writeFileSync(join(dir, "src/ui/index.html"), "<b>");
    makePackage(app, join(dir, "src"), made);
    assert.notEqual(build(), first);
    const to = join(dir, "packages", app.id);
    put(made, to);
    writeFileSync(join(to, "old"), "");
    put(made, to);
    assert.equal(existsSync(join(to, "old")), false);
    assert.throws(() => makePackage({ ...app, server: { ...app.server, program: "gone" } }, join(dir, "src"), made), /"server.build" has to make it/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a driver is a package of files, and nothing is run from it", () => {
  const { server, window, plugin, ...rest } = words();
  const about = { ...rest, kind: "driver", driver: { files: { "it.driver": "it", BUILD: "stamp" } } };
  const { app, problems } = read(about, example);
  assert.deepEqual(problems, []);
  assert.deepEqual(formats(app, undefined, true), ["shell"]);
  assert.throws(() => formats(app, "vst3", true), /only made for audio-shell/);
  assert.match(read({ ...about, server }, example).problems.join(" "), /A driver has no server/);
  assert.match(read({ ...about, driver: { files: { "../it": "it" } } }, example).problems.join(" "), /driver\.files/);
  assert.match(read({ ...words(), with: ["../x"] }, example).problems.join(" "), /with has to be/);
  const dir = mkdtempSync(join(tmpdir(), "toolbox-"));
  try {
    mkdirSync(join(dir, "it"));
    for (const f of ["it/x", "stamp", "icon.png"]) writeFileSync(join(dir, f), f);
    makePackage(app, dir, join(dir, "made"));
    assert.ok(existsSync(join(dir, "made/files/it.driver/x")) && existsSync(join(dir, "made/files/BUILD")));
    assert.equal(existsSync(join(dir, "made/bin")), false);
    const said = JSON.parse(readFileSync(join(dir, "made/audio-shell.json"), "utf8"));
    assert.deepEqual([said.kind, "server" in said], ["driver", false]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("CMake gets every value whole", () => {
  const { app } = load(example);
  const said = describe({ ...app, maker: "A  (B) #1" }, "/my apps/beep", "/w/package.json");
  assert.match(said, /^set\(APP_MAKER \[==\[A  \(B\) #1\]==\]\)$/m);
  assert.match(said, /^set\(APP_SOUND \[==\[\/my apps\/beep\/sound\/beep\.cmake\]==\]\)$/m);
  assert.match(said, /^set\(APP_CATEGORIES \[==\[Instrument\]==\] \[==\[Synth\]==\]\)$/m);
  assert.match(describe({ ...app, plugin: undefined }, "/x", "/w"), /^set\(APP_IS_PLUGIN \[==\[FALSE\]==\]\)$/m);
});

test("each thing goes where audio-shell and DAWs look", () => {
  const { app } = load(example);
  const kept = process.env.XDG_CONFIG_HOME;
  delete process.env.XDG_CONFIG_HOME;
  const at = places(app, "/home/me", true);
  if (kept !== undefined) process.env.XDG_CONFIG_HOME = kept;
  assert.equal(at.shell, "/home/me/.config/audio-shell/packages/xyz.tjrb.beep");
  assert.equal(at.app, "/home/me/Applications/Beep.app");
  assert.equal(at.vst3, "/home/me/Library/Audio/Plug-Ins/VST3/Beep.vst3");
  assert.equal(at.au, "/home/me/Library/Audio/Plug-Ins/Components/Beep.component");
});

/** The page as the native window has it, with JUCE's half played here. */
function nativePage(href = "http://127.0.0.1:7990/", more = {}) {
  const sent = [];
  let tell;
  const clicks = [];
  const complaints = [];
  /** A link as a page has it. One that isn't in the page is heard by no listener. */
  class Anchor {
    download = "";
    isConnected = false;
    get protocol() { return new URL(this.href).protocol; }
    get pathname() { return new URL(this.href).pathname; }
    hasAttribute(name) { return name === "download"; }
    click() { complaints.push("the browser's own click"); }
  }
  const context = {
    location: new URL(href),
    addEventListener: (type, f) => type === "click" && clicks.push(f),
    Element: Anchor,
    HTMLElement: Anchor,
    HTMLAnchorElement: Anchor,
    URL: class extends URL {},
    Blob, TextEncoder, atob, btoa, fetch: more.fetch, console: { error: (...words) => complaints.push(words.join(" ")) },
    __JUCE__: { backend: { emitEvent: (name, m) => sent.push(JSON.parse(JSON.stringify([name, m]))), addEventListener: (name, f) => name === "host" && (tell = f) } },
  };
  context.window = context;
  vm.createContext(context);
  const at = { origin: "http://127.0.0.1:7990", key: "k", kind: "plugin", sound: true, token: "", capture: false };
  vm.runInContext(readFileSync(join(here, "../juce/page/bridge.js"), "utf8").replace("__AT__", JSON.stringify(at)), context);
  return { win: context, sent, clicks, complaints, tell: (m) => tell(m) };
}

test("every program a package brings along is found, to be signed", () => {
  const folder = mkdtempSync(join(tmpdir(), "programs-"));
  mkdirSync(join(folder, "files/ui"), { recursive: true });
  const arm = Buffer.from("cffaedfe0c000001", "hex");
  writeFileSync(join(folder, "server"), arm);
  writeFileSync(join(folder, "files/helper"), arm);
  writeFileSync(join(folder, "files/ui/index.html"), "<title>x</title>");
  writeFileSync(join(folder, "files/ui/empty"), "");
  assert.deepEqual(machO(folder), [join(folder, "files/helper"), join(folder, "server")]);
  rmSync(folder, { recursive: true });
});

test("in a native window the SDK talks to the window", () => {
  const p = nativePage();
  assert.deepEqual([nativeWindow(p.win).kind, nativeWindow(p.win).sound, nativeWindow(p.win).token], ["plugin", true, null]);
  p.tell({ type: "host.context", bpm: 120 }); // before the page listens
  const got = [];
  const shell = connectShell({ app: "a", view: "main", onMessage: (m) => got.push(m), win: p.win });
  assert.deepEqual(p.sent, [["page", { key: "k", m: { type: "app.ready", app: "a", contract: 1, view: "main" } }]]);
  assert.deepEqual(got, [{ type: "host.context", bpm: 120 }], "what was said before is said again");
  p.tell({ type: "app.sound", body: 1 });
  shell.send({ type: "app.sound", body: 2 });
  shell.close();
  p.tell({ type: "app.sound", body: 3 });
  assert.deepEqual(got.at(-1), { type: "app.sound", body: 1 });
  assert.deepEqual(p.sent.at(-1)[1].m, { type: "app.sound", body: 2 });
});

test("another site's page in the window gets nothing", () => {
  for (const href of ["https://evil.example/", "http://127.0.0.1:7991/", "http://127.0.0.2:7990/"])
    assert.equal(nativePage(href).win.audioShell, undefined, href);
});

test("a link to another site goes to the person's browser", () => {
  const p = nativePage();
  const click = (href, target = "") => {
    let stopped = false;
    const u = new URL(href, p.win.location);
    const a = Object.assign(new p.win.Element(), { origin: u.origin, href: u.href, target, hasAttribute: () => false });
    a.closest = () => a;
    p.clicks.forEach((f) => f({ target: a, defaultPrevented: false, preventDefault: () => (stopped = true) }));
    return stopped;
  };
  assert.equal(click("/more"), false);
  assert.equal(click("https://example.com/x"), true);
  assert.deepEqual(p.sent.at(-1)[1].m, { type: "page.open", url: "https://example.com/x" });
  assert.equal(click("mailto:me@example.com"), false);
});

test("a file to keep goes to the window, which asks where to put it", async () => {
  const answer = { ok: true, status: 200, headers: new Headers({ "content-disposition": 'attachment; filename="set.mid"' }), blob: async () => new Blob(["mid"]) };
  const p = nativePage(undefined, { fetch: async (url) => (url.endsWith("/gone") ? { ok: false, status: 404 } : answer) });
  const { win } = p;
  const keep = async (href, download = "") => {
    const a = Object.assign(new win.HTMLAnchorElement(), { href, download });
    a.click();
    return a;
  };
  const settled = () => new Promise((r) => setTimeout(r, 20));
  // What pages do: the address is let go of right after the click.
  const url = win.URL.createObjectURL(new Blob(["beep"]));
  await keep(url, "beep.wav");
  win.URL.revokeObjectURL(url);
  await settled();
  await keep("data:text/plain;base64,aGk=", "hi.txt");
  await settled();
  await keep("data:text/plain,a%20b", "ab.txt");
  await settled();
  await keep("http://127.0.0.1:7990/api/midi");
  await settled();
  assert.deepEqual(p.sent.map(([, { m }]) => [m.type, m.name, atob(m.data)]), [
    ["page.save", "beep.wav", "beep"],
    ["page.save", "hi.txt", "hi"],
    ["page.save", "ab.txt", "a b"],
    ["page.save", "set.mid", "mid"],
  ]);
  await keep("http://127.0.0.1:7990/gone", "x");
  await settled();
  assert.equal(p.sent.length, 5);
  assert.equal(p.sent.at(-1)[1].m.type, "page.problem", "a person is told when it isn't kept");
  assert.match(p.sent.at(-1)[1].m.text, /^x wasn't saved: .*answered 404\.$/);
});
