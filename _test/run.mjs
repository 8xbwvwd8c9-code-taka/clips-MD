import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";

import { EXT } from "./env.mjs";
const vendor = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"].map((f) =>
  fs.readFileSync(path.join(EXT, f), "utf8")
);

const targets = process.argv.slice(2);
if (!targets.length) { console.error("usage: node run.mjs <url>..."); process.exit(1); }

for (const url of targets) {
  console.log("\n=== " + url);
  let html;
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36" } });
    html = await res.text();
  } catch (e) {
    console.log("fetch failed: " + e.message);
    continue;
  }
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  for (const code of vendor) window.eval(code);
  const t0 = Date.now();
  const out = window.Clipper.extract(window.document, url);
  console.log("title  : " + out.title);
  console.log("chars  : " + out.meta.chars + "  words: " + out.meta.words + "  cjk: " + out.meta.cjk);
  console.log("mode: " + out.meta.mode + "  nodes: " + out.meta.nodes + "  bodyChars: " + out.meta.bodyChars + "  ms: " + (Date.now() - t0));
  console.log("--- first 500 ---");
  console.log(out.markdown.slice(0, 500));
}