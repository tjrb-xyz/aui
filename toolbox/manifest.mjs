// SPDX-License-Identifier: MIT
// Reads an app's description, audio-shell.json (toolbox/GUIDE.md has every field), and says what is
// wrong with it in sentences. Pure but for reading the version from a file the description names.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export const FILE = "audio-shell.json";
export const VERSION = 1;
/** What the toolbox can make from one description. */
export const FORMATS = ["shell", "app", "vst3", "au"];

// Plain ASCII: these go into the plugin's own tables, which DAWs read in many ways.
const text = (max) => (v) => typeof v === "string" && v.trim() === v && v !== "" && v.length <= max && !/[^ -~]|["\\$;]/.test(v);
const words = (v) => Array.isArray(v) && v.length <= 32 && v.every((w) => typeof w === "string" && w.length <= 1000 && !/\p{Cc}/u.test(w));
const number = (min, max) => (v) => Number.isInteger(v) && v >= min && v <= max;
/** A path inside the app's own folder. */
const inside = (v) => typeof v === "string" && v !== "" && !/[\p{Cc}"\\$;]/u.test(v) && !v.startsWith("/") && !v.split("/").includes("..");

const isId = (v) => typeof v === "string" && /^[A-Za-z0-9][A-Za-z0-9.-]{2,100}$/.test(v);

// [field, test, what it has to be, needed]
const TOP = [
  ["audio_shell", (v) => v === VERSION, `${VERSION}, the version of this file's format`, true],
  ["id", isId, "letters, digits, dots and dashes, the same id the app's server says", true],
  ["name", (v) => text(60)(v) && !v.includes("/"), "the app's name, in plain ASCII without quotes, /, $ or ;", true],
  ["maker", text(60), "who makes it, as DAWs list it, in plain ASCII", true],
  ["website", (v) => typeof v === "string" && /^https:\/\/[\w./-]+$/.test(v), "an https:// address", false],
  ["summary", text(200), "one sentence, in plain ASCII without quotes, $ or ;", true],
  ["icon", (v) => inside(v) && v.endsWith(".png"), "a .png in the app's folder, 512 px or more", false],
  ["with", (v) => Array.isArray(v) && v.length <= 8 && v.every(isId), "a list of ids of packages that are installed together with it", false],
];
const filesOf = (name) => (v) => v && typeof v === "object" && !Array.isArray(v) && Object.entries(v).every(([to, from]) => name.test(to) && inside(from));
const SERVER = [
  ["program", inside, "the path of the server's program once it is built", true],
  ["build", (v) => Array.isArray(v) && v.length <= 8 && v.every((c) => words(c) && c.length > 0), "a list of commands, each a list of words", false],
  ["run", words, "the words that start it. {port} is its port, {files} is the folder of its files", true],
  ["share", words, "the words added to run when it is shared with the tailnet", false],
  ["port", number(1024, 65535), "a port from 1024 to 65535", true],
  ["files", filesOf(/^[\w-]+$/), 'the files it needs, as {"ui": "dist"}', false],
  ["token_file", (v) => typeof v === "string" && /^\{(data|config|home)\}\/[\w. /-]+$/.test(v) && !v.split("/").includes(".."), "{data}/…, {config}/… or {home}/…, where the server keeps the token its own page needs", false],
];
/** audio-engine's driver: files the engine looks for, and nothing audio-shell runs. */
const DRIVER = [
  ["build", SERVER.find(([f]) => f === "build")[1], "a list of commands, each a list of words", false],
  ["files", filesOf(/^[\w-][\w.-]*$/), 'the files the engine looks for, as {"NAME": "path"}', true],
];
const WINDOW = [
  ["path", (v) => typeof v === "string" && /^\/[^\s"\\$;]*$/.test(v), "a path on the app's own server, such as /", true],
  ["width", number(300, 4000), "a number of pixels", true],
  ["height", number(200, 3000), "a number of pixels", true],
];
const code = (v) => typeof v === "string" && /^[A-Za-z0-9]{4}$/.test(v) && /[A-Z]/.test(v);
const PLUGIN = [
  ["kind", (v) => v === "instrument" || v === "effect", '"instrument" (it plays from MIDI) or "effect" (it sits on a track and hears it)', true],
  ["maker_code", code, "four letters or digits, one of them a capital, the same for all of the maker's plugins", true],
  ["code", code, "four letters or digits, one of them a capital, for this plugin alone", true],
  ["bundle_id", (v) => typeof v === "string" && /^[A-Za-z0-9.-]{3,100}$/.test(v), "a reverse domain name", true],
  ["categories", (v) => words(v) && v.length > 0 && v.every((w) => /^[A-Z][A-Za-z ]+$/.test(w)), 'VST3 categories, such as ["Instrument", "Sampler"]', true],
  ["sound", (v) => inside(v) && v.endsWith(".cmake"), "a .cmake file that adds the app's own sound", false],
];

function check(where, fields, value, problems) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    problems.push(`${where || "The file"} has to be an object.`);
    return;
  }
  const at = (field) => (where ? `${where}.${field}` : field);
  for (const [field, ok, what, needed] of fields) {
    if (value[field] === undefined) {
      if (needed) problems.push(`${at(field)} is missing. It is ${what}.`);
    } else if (!ok(value[field])) problems.push(`${at(field)} has to be ${what}.`);
  }
  const known = new Set(fields.map(([f]) => f));
  for (const field of Object.keys(value)) {
    if (!known.has(field) && !(where === "" && ["$comment", "version", "kind", "server", "window", "plugin", "driver"].includes(field)))
      problems.push(`${at(field)} is not a field the toolbox knows.`);
  }
}

/** The version, kept in one place: a number here, or {"file": "Cargo.toml"} or {"file": "package.json"}. */
function version(v, folder, problems) {
  let found = v;
  if (v && typeof v === "object" && inside(v.file)) {
    let body;
    try {
      body = readFileSync(join(folder, v.file), "utf8");
    } catch (e) {
      problems.push(`version.file can't be read: ${e.message}.`);
      return null;
    }
    if (v.file.endsWith(".json")) {
      try {
        found = JSON.parse(body).version;
      } catch (e) {
        problems.push(`version.file is not JSON: ${e.message}.`);
        return null;
      }
    } else found = /^\s*version\s*=\s*"([^"]+)"/m.exec(body)?.[1];
  }
  if (typeof found === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(found)) return found;
  problems.push('version has to be three numbers, such as "0.1.0", or {"file": "Cargo.toml"} where that file has them.');
  return null;
}

/** A description, checked: { app, problems }. `app` is null when there is a problem. */
export function read(value, folder) {
  const problems = [];
  check("", TOP, value, problems);
  if (!value || typeof value !== "object" || Array.isArray(value)) return { app: null, problems };
  const v = version(value.version, folder, problems);
  if (value.kind === "driver") {
    check("driver", DRIVER, value.driver, problems);
    for (const part of ["server", "window", "plugin"]) if (value[part] !== undefined) problems.push(`A driver has no ${part}.`);
  } else {
    if (value.kind !== undefined && value.kind !== "app") problems.push('kind has to be "app" or "driver".');
    if (value.driver !== undefined) problems.push('Only a package with "kind": "driver" has a driver.');
    check("server", SERVER, value.server, problems);
    check("window", WINDOW, value.window, problems);
    if (value.plugin !== undefined) check("plugin", PLUGIN, value.plugin, problems);
  }
  return { app: problems.length ? null : { ...value, version: v }, problems };
}

export function load(folder) {
  const file = join(folder, FILE);
  let value;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return { app: null, problems: [`${file} can't be read: ${e.message}.`] };
  }
  return read(value, folder);
}

/** What audio-shell, the app and the plugin need to run the server: no build steps, nothing of the maker's machine. */
export function packaged(app) {
  const about = {
    audio_shell: VERSION,
    id: app.id,
    name: app.name,
    version: app.version,
    summary: app.summary,
    ...(app.with?.length ? { with: app.with } : {}),
  };
  if (app.kind === "driver") return { ...about, kind: "driver" };
  const program = app.server.program.split("/").at(-1);
  const { run, share = [], port, token_file } = app.server;
  return {
    ...about,
    server: { program, run, share, port, ...(token_file ? { token_file } : {}) },
  };
}
