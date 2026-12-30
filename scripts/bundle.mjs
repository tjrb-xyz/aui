#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Puts audio-shell together in one folder: audio-shelld, audio-engine beside it (a part of audio-shell, built
// from its own checkout and kept a program of its own), and the packages it can install.
//
//   node scripts/bundle.mjs --audio-engine CHECKOUT [--package FOLDER]… [--out DIR] [--debug]
//
// Each package is a folder the toolbox made (toolbox/GUIDE.md). audio-engine and some packages are under licences
// of their own: whether the folder may be given to others depends on them, not on aui's MIT.

import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { put } from "../toolbox/build.mjs";
import { FILE } from "../toolbox/manifest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const exe = process.platform === "win32" ? ".exe" : "";

class Stop extends Error {}

function run(words, cwd) {
  console.log(`$ ${words.join(" ")}`);
  const { status, error } = spawnSync(words[0], words.slice(1), { cwd, stdio: "inherit" });
  if (error) throw new Stop(`${words[0]} can't be started: ${error.message}.`);
  if (status !== 0) throw new Stop(`${words[0]} ended with ${status}.`);
}

/** Builds one program of a Rust checkout and says where it is. */
function cargo(folder, name, debug) {
  run(["cargo", "build", "--locked", "-p", name, ...(debug ? [] : ["--release"])], folder);
  const target = process.env.CARGO_TARGET_DIR ? resolve(folder, process.env.CARGO_TARGET_DIR) : join(folder, "target");
  return join(target, debug ? "debug" : "release", name + exe);
}

function main() {
  const { values: o } = parseArgs({
    options: {
      "audio-engine": { type: "string" },
      package: { type: "string", multiple: true, default: [] },
      out: { type: "string", default: join(root, "build", "audio-shell") },
      debug: { type: "boolean", default: false },
    },
  });
  if (!o["audio-engine"]) throw new Stop("audio-engine is part of audio-shell. Say where its checkout is: --audio-engine PATH.");
  // Read them all before anything is built, which takes minutes.
  const packages = o.package.map((p) => {
    const folder = resolve(p);
    if (!existsSync(join(folder, FILE))) throw new Stop(`${folder} is not a package: it has no ${FILE}. aui's toolbox makes one.`);
    return { folder, id: JSON.parse(readFileSync(join(folder, FILE), "utf8")).id };
  });
  const out = resolve(o.out);
  run([process.execPath, "scripts/build.mjs"], root);
  const programs = [cargo(join(root, "server"), "audio-shelld", o.debug), cargo(resolve(o["audio-engine"]), "audio-engined", o.debug)];

  mkdirSync(out, { recursive: true });
  // A new file each time: a Mac refuses a program that was changed in place while it ran.
  for (const [program, name] of [[programs[0], "audio-shelld"], [programs[1], "audio-engined"]]) {
    rmSync(join(out, name + exe), { force: true });
    cpSync(program, join(out, name + exe));
  }
  rmSync(join(out, "packages"), { recursive: true, force: true });
  for (const { folder, id } of packages) put(folder, join(out, "packages", id));
  console.log(`\nMade ${out}\nStart it with ${join(out, "audio-shelld" + exe)}`);
}

try {
  main();
} catch (e) {
  if (!(e instanceof Stop) && !e.code?.startsWith("ERR_PARSE_ARGS")) throw e;
  console.error(e.message);
  process.exitCode = 1;
}
