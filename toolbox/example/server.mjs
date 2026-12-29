#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// The example's server: it says what it is, lets audio-shell frame it, and serves its page. A real app's
// is a program of its own; this one needs Node on the PATH.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { port: { type: "string", default: "7990" }, files: { type: "string" }, share: { type: "boolean" } } });
const port = Number(values.port);
const TYPES = { html: "text/html", css: "text/css", mjs: "text/javascript" };
const ABOUT = {
  contract: 1,
  id: "xyz.tjrb.beep",
  name: "Beep",
  version: "0.1.0",
  summary: "The toolbox's example: a page, a sine wave and one knob.",
  views: [{ id: "main", name: "Beep", url: "/?embed=1" }],
};
// audio-shell gives its own addresses when it starts an app.
const shells = (process.env.AUDIO_SHELL_ORIGINS ?? "http://127.0.0.1:8475").split(" ").filter((o) => /^https?:\/\/[\w.:[\]-]+$/.test(o));

const answer = (req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path === "/.well-known/audio-shell-app") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify(ABOUT));
  }
  const file = path === "/" ? "index.html" : path.slice(1);
  if (!/^[\w-]+\.(html|css|mjs)$/.test(file)) return res.writeHead(404).end();
  let body;
  try {
    body = readFileSync(join(values.files, "page", file));
  } catch {
    return res.writeHead(404).end();
  }
  res.setHeader("content-type", TYPES[file.split(".")[1]]);
  res.setHeader("content-security-policy", `frame-ancestors 'self' ${shells.join(" ")}`);
  res.end(body);
};

// This computer always. The tailnet only when it is shared, by its own address and never by 0.0.0.0.
const tailnet = Object.values(networkInterfaces()).flat().filter((a) => a.family === "IPv4" && /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(a.address)).map((a) => a.address);
for (const host of ["127.0.0.1", ...(values.share ? tailnet : [])])
  createServer(answer).listen(port, host, () => console.log(`Beep answers at http://${host}:${port}`)).on("error", (e) => {
    console.error(e.message);
    process.exit(1);
  });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0));
