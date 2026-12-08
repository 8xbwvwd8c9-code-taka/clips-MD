import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";

import { EXT } from "./env.mjs";
const files = ["expand.js", "vendor/readability.js", "vendor/turndown.js", "extractor.js"];
const url = process.argv[2] || "https://example.com/";

const html = await (await fetch(url, { headers: { "user-agent": "Mozilla/5.0 Chrome/131.0" } })).text();
const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
for (const f of files) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));

const t0 = Date.now();
const info = await dom.window.ClipperExpand.run({ maxMs: 1500 });
const out = dom.window.Clipper.extract(dom.window.document, url);
console.log("expand:", JSON.stringify(info));
console.log("elapsed:", Date.now() - t0, "ms");
console.log("overlay left behind:", dom.window.document.querySelectorAll("div[style*='2147483647']").length);
console.log("extract:", out.meta.chars, "chars, mode:", out.meta.mode);