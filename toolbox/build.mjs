#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Makes an audio-shell app from its folder: the package audio-shell runs, the standalone app, the VST3
// and the AU. toolbox/GUIDE.md goes through it step by step.
//
//   node toolbox/build.mjs APP_FOLDER [--formats shell,app,vst3,au] [--out DIR] [--no-server-build]
//                          [--juce DIR] [--sign IDENTITY] [--install] [--check] [--quick]

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { FILE, FORMATS, load, packaged } from "./manifest.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const mac = process.platform === "darwin";
const exe = process.platform === "win32" ? ".exe" : "";

class Stop extends Error {}
const say = (text) => console.log(`\n== ${text}`);

function run(words, cwd) {
  console.log(`$ ${words.join(" ")}`);
  const { status, error } = spawnSync(words[0], words.slice(1), { cwd, stdio: "inherit" });
  if (error) throw new Stop(`${words[0]} can't be started: ${error.message}.`);
  if (status !== 0) throw new Stop(`${words[0]} ended with ${status}.`);
}

/** The formats to make: those asked for, or every one this system and this app have. */
export function formats(app, asked, onMac = mac) {
  const can = app.kind === "driver" || !app.icon ? ["shell"] : FORMATS.filter((f) => (f !== "au" || onMac) && (app.plugin || !["vst3", "au"].includes(f)));
  if (!asked) return can;
  const want = [...new Set(asked.split(",").map((f) => f.trim()))];
  for (const f of want) {
    if (!FORMATS.includes(f)) throw new Stop(`"${f}" is not a format. There are ${FORMATS.join(", ")}.`);
    if (app.kind === "driver" && f !== "shell") throw new Stop(`${app.name} is a driver: it is only made for audio-shell.`);
    if (!app.icon && f !== "shell") throw new Stop(`${app.name} has no "icon" in its ${FILE}, which its ${f} needs.`);
    if (!app.plugin && !can.includes(f)) throw new Stop(`${app.name} has no "plugin" part in its ${FILE}, so it has no ${f}.`);
    if (!can.includes(f)) throw new Stop("An AU is made on a Mac.");
  }
  return want;
}

/** The folder audio-shell runs, and which the standalone app carries. */
export function makePackage(app, folder, to) {
  const about = packaged(app);
  const driver = app.kind === "driver";
  const part = driver ? "driver" : "server";
  const missing = (path) => new Stop(`${path} is not there. "${part}.build" has to make it.`);
  const program = driver ? null : join(folder, app.server.program + exe);
  if (program && !existsSync(program)) throw missing(program);
  rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  if (program) {
    mkdirSync(join(to, "bin"));
    about.server.program += exe;
    cpSync(program, join(to, "bin", about.server.program), { dereference: true });
    chmodSync(join(to, "bin", about.server.program), 0o755);
  }
  for (const [name, from] of Object.entries(app[part].files ?? {})) {
    const source = join(folder, from);
    if (!existsSync(source)) throw missing(source);
    cpSync(source, join(to, "files", name), { recursive: true, dereference: true });
  }
  if (app.icon) cpSync(join(folder, app.icon), join(to, "icon.png"), { dereference: true });
  // The same version can be built twice. audio-shell offers an update when this differs.
  about.build = digest(to);
  writeFileSync(join(to, FILE), JSON.stringify(about, null, 2) + "\n");
}

/** Names what is in a folder: the same files give the same twelve letters. */
function digest(folder) {
  const sum = createHash("sha256");
  const files = readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
  for (const f of files.sort()) sum.update(`${relative(folder, f)}\0${statSync(f).size}\0`).update(readFileSync(f));
  return sum.digest("hex").slice(0, 12);
}

/** The app, as set() lines for toolbox/juce/CMakeLists.txt. */
export function describe(app, folder, packageJson) {
  const p = app.plugin;
  const set = {
    APP_ID: app.id,
    APP_NAME: app.name,
    APP_MAKER: app.maker,
    APP_WEBSITE: app.website ?? "",
    APP_VERSION: app.version,
    APP_SUMMARY: app.summary,
    APP_ICON: join(folder, app.icon),
    APP_PACKAGE_JSON: packageJson,
    APP_WINDOW_PATH: app.window.path,
    APP_WINDOW_WIDTH: app.window.width,
    APP_WINDOW_HEIGHT: app.window.height,
    APP_IS_PLUGIN: p ? "TRUE" : "FALSE",
    APP_KIND: p?.kind ?? "effect",
    APP_BUNDLE_ID: p?.bundle_id ?? app.id,
    APP_MAKER_CODE: p?.maker_code ?? "AShl",
    APP_CODE: p?.code ?? "Appl",
    APP_SOUND: p?.sound ? join(folder, p.sound) : "",
  };
  const lines = Object.entries(set).map(([k, v]) => `set(${k} [==[${v}]==])`);
  lines.push(`set(APP_CATEGORIES ${(p?.categories ?? ["Fx"]).map((c) => `[==[${c}]==]`).join(" ")})`);
  return `# Written by toolbox/build.mjs from ${FILE}.\n${lines.join("\n")}\n`;
}

function one(folder, ending) {
  const found = existsSync(folder) ? readdirSync(folder).find((f) => f.endsWith(ending)) : undefined;
  if (!found) throw new Stop(`The build made no ${ending || "program"} in ${folder}.`);
  return join(folder, found);
}

/** Copies beside its place and then swaps it in: audio-shell never sees half of a package. */
export function put(from, to) {
  const next = `${to}.new`;
  rmSync(next, { recursive: true, force: true });
  mkdirSync(dirname(to), { recursive: true });
  cpSync(from, next, { recursive: true, verbatimSymlinks: true });
  rmSync(to, { recursive: true, force: true });
  renameSync(next, to);
  return to;
}

/** A Mac runs nothing unsigned. "-" signs for this Mac alone; an identity from Apple, for others. */
function sign(what, identity, ...more) {
  const real = identity === "-" ? [] : ["--options", "runtime", "--timestamp"];
  run(["codesign", "--force", "--sign", identity, ...real, ...more, what]);
}

/** A Mac's programs and libraries in a folder: the server, and any other program it brings along. */
export function machO(folder) {
  const starts = new Set(["cffaedfe", "cefaedfe", "cafebabe", "cafebabf"]);
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name))
    .filter((path) => {
      const first = Buffer.alloc(4);
      const file = openSync(path, "r");
      try {
        readSync(file, first, 0, 4, 0);
      } finally {
        closeSync(file);
      }
      return starts.has(first.toString("hex"));
    })
    .sort();
}

function juce(app, folder, want, out, options) {
  const work = join(out, "work");
  const packageJson = join(work, "package.json");
  mkdirSync(work, { recursive: true });
  writeFileSync(packageJson, JSON.stringify(packaged(app)));
  const about = join(work, "app.cmake");
  writeFileSync(about, describe(app, folder, packageJson));

  const ninja = spawnSync("ninja", ["--version"]).status === 0;
  run([
    "cmake", "-S", join(here, "juce"), "-B", join(work, "juce"), ...(ninja ? ["-G", "Ninja"] : []),
    "-DCMAKE_BUILD_TYPE=Release", `-DAUDIO_SHELL_APP=${about}`, `-DAUDIO_SHELL_CHECK=${options.check ? "ON" : "OFF"}`,
    `-DAUDIO_SHELL_QUICK=${options.quick ? "ON" : "OFF"}`,
    ...(options.juce ? [`-DFETCHCONTENT_SOURCE_DIR_JUCE=${resolve(options.juce)}`] : []),
  ]);
  const targets = { app: "audio_shell_app_Standalone", vst3: "audio_shell_app_VST3", au: "audio_shell_app_AU" };
  run([
    "cmake", "--build", join(work, "juce"), "--config", "Release", "--parallel",
    "--target", ...want.map((f) => targets[f]), ...(options.check ? ["audio_shell_check"] : []),
  ]);

  const made = {};
  const artefacts = join(work, "juce", "audio_shell_app_artefacts", "Release");
  if (want.includes("app")) {
    const from = one(join(artefacts, "Standalone"), mac ? ".app" : exe);
    // On a Mac the server goes inside the app. Elsewhere it lies beside the program.
    made.app = put(from, mac ? join(out, `${app.name}.app`) : join(out, app.name, app.name + exe));
    const carried = mac ? join(made.app, "Contents/Resources/package") : join(out, app.name, "package");
    put(join(out, app.id), carried);
    if (mac) {
      // Each program by itself, before the app around them. The one that hears an input needs the right to,
      // and that may be any of them.
      const rights = ["--entitlements", join(here, "juce", "app.entitlements")];
      for (const program of machO(carried)) sign(program, options.sign, ...rights);
      sign(made.app, options.sign, ...rights);
    }
  }
  for (const [format, folderName, ending] of [["vst3", "VST3", ".vst3"], ["au", "AU", ".component"]]) {
    if (!want.includes(format)) continue;
    made[format] = put(one(join(artefacts, folderName), ending), join(out, app.name + ending));
    if (mac) sign(made[format], options.sign);
  }
  if (options.check) made.check = checkProgram(join(work, "juce", "audio_shell_check_artefacts", "Release"));
  return made;
}

const checkProgram = (folder) => (mac ? join(folder, "audio-shell-check.app/Contents/MacOS/audio-shell-check") : join(folder, "audio-shell-check" + exe));

/** Where audio-shell and DAWs look on this computer. */
export function places(app, home = homedir(), onMac = mac) {
  const config = process.env.XDG_CONFIG_HOME?.startsWith("/") ? process.env.XDG_CONFIG_HOME : join(home, ".config");
  return {
    shell: join(config, "audio-shell/packages", app.id),
    app: onMac ? join(home, "Applications", `${app.name}.app`) : null,
    vst3: join(home, onMac ? "Library/Audio/Plug-Ins/VST3" : ".vst3", `${app.name}.vst3`),
    au: join(home, "Library/Audio/Plug-Ins/Components", `${app.name}.component`),
  };
}

function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      formats: { type: "string" },
      out: { type: "string" },
      juce: { type: "string" },
      sign: { type: "string", default: "-" },
      "no-server-build": { type: "boolean" },
      install: { type: "boolean" },
      check: { type: "boolean" },
      quick: { type: "boolean" },
    },
  });
  if (positionals.length !== 1) throw new Stop(`Give it the app's folder, the one with ${FILE} in it.`);
  const folder = resolve(positionals[0]);
  const { app, problems } = load(folder);
  if (!app) throw new Stop(`${join(folder, FILE)}:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  const want = formats(app, o.formats);
  const out = o.out ? resolve(o.out) : join(folder, "build", "audio-shell");
  say(`${app.name} ${app.version}: ${want.join(", ")}`);

  const made = {};
  if (want.includes("shell") || want.includes("app")) {
    if (!o["no-server-build"]) for (const words of app[app.kind === "driver" ? "driver" : "server"].build ?? []) run(words, folder);
    makePackage(app, folder, join(out, app.id));
    made.shell = join(out, app.id);
  }
  const native = want.filter((f) => f !== "shell");
  if (native.length) Object.assign(made, juce(app, folder, native, out, { ...o, check: o.check && app.plugin }));
  if (!want.includes("shell")) delete made.shell;

  if (o.check) {
    for (const f of ["vst3", "au"]) {
      if (!made[f]) continue;
      say(`Opening the ${f.toUpperCase()} as a DAW does`);
      run([made.check, made[f]]);
    }
  }
  if (o.install) {
    const to = places(app);
    // The app carries the package too. Off a Mac, where nothing looks inside apps, it stays where it was made.
    for (const f of FORMATS) if (made[f] && to[f]) made[f] = put(made[f], to[f]);
  }
  say("Made");
  for (const f of [...FORMATS, "check"]) if (made[f]) console.log(`${f.padEnd(6)} ${made[f]}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    if (!(e instanceof Stop) && e.code !== "ERR_PARSE_ARGS_UNKNOWN_OPTION") throw e;
    console.error(e.message);
    process.exitCode = 1;
  }
}
