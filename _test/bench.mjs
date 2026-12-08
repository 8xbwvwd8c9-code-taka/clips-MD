import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT, TEST } from "./env.mjs";
const files = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"];
const code = files.map((f) => fs.readFileSync(path.join(EXT, f), "utf8"));
const urls = JSON.parse(fs.readFileSync(path.join(TEST, "bench-urls.json"), "utf8"));
const rows = [];
for (const url of urls) {
  let html = "";
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", "accept-language": "zh-TW,zh;q=0.9,en;q=0.8" } });
    html = await res.text();
  } catch (e) { rows.push([url, "FETCH-ERR", 0, 0, "-"]); continue; }
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  for (const c of code) dom.window.eval(c);
  const t0 = Date.now();
  let out;
  try { out = dom.window.Clipper.extract(dom.window.document, url, { links: "none" }); }
  catch (e) { rows.push([url, "EXTRACT-ERR", 0, 0, String(e).slice(0, 40)]); continue; }
  const ms = Date.now() - t0;
  const coverage = out.meta.bodyChars ? Math.round((out.meta.chars / out.meta.bodyChars) * 100) : 0;
  rows.push([url, out.meta.mode, out.meta.chars, ms, coverage + "%"]);
}
for (const r of rows) console.log([r[0].slice(0, 62), r[1], "chars=" + r[2], "ms=" + r[3], "cov=" + r[4]].join("  "));