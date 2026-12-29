// SPDX-License-Identifier: MIT
// Screenshots of the gallery in each theme and mode, into .shots/ (not committed).
// Uses the preinstalled Playwright and Chromium: node scripts/shot.mjs [--scale 2]

import { createServer } from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { dirname, join, extname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(import.meta.url)("playwright");
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  try {
    const body = await readFile(join(root, path));
    res.writeHead(200, { "content-type": types[extname(path)] || "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;
const scale = Number(process.argv[process.argv.indexOf("--scale") + 1]) || 1;
const runs = [
  ["graphite", "dark", "neutral", "standard"],
  ["graphite", "light", "neutral", "standard"],
  ["graphite", "dark", "warm", "more"],
  ["mazika", "light", "neutral", "standard"],
  ["mazika", "dark", "neutral", "standard"],
  ["pip", "light", "neutral", "standard"],
  ["pip", "dark", "neutral", "standard"],
  ["mazika", "light", "neutral", "standard", "ar"],
];
const browser = await chromium.launch();
await mkdir(join(root, ".shots"), { recursive: true });
try {
  for (const [theme, mode, tint, contrast, lang = "en"] of runs) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: scale });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    await page.goto(`http://127.0.0.1:${port}/gallery/index.html?theme=${theme}&mode=${mode}&tint=${tint}&contrast=${contrast}&lang=${lang}`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const file = join(root, ".shots", `gallery-${theme}-${mode}-${tint}-${contrast}${lang === "en" ? "" : `-${lang}`}.png`);
    await page.screenshot({ path: file, fullPage: true });
    console.log(file, errors.length ? `errors: ${errors.join(" | ")}` : "no errors");
    await page.close();
  }
} finally {
  await browser.close();
  server.close();
}
