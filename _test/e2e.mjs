import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";

import { EXT } from "./env.mjs";
const code = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"].map((f) => fs.readFileSync(path.join(EXT, f), "utf8"));
const url = process.argv[2];
const html = await (await fetch(url, { headers: { "user-agent": "Mozilla/5.0 Chrome/131.0" } })).text();
const dom = new JSDOM(html, { url, runScripts: "outside-only" });
for (const c of code) dom.window.eval(c);
const payload = dom.window.Clipper.extract(dom.window.document, url);
const res = await fetch("http://127.0.0.1:8787/clip", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
const out = await res.json();
console.log(JSON.stringify(out, null, 2));
const saved = fs.readFileSync(out.path, "utf8");
console.log("--- head of saved file ---");
console.log(saved.slice(0, 420));
