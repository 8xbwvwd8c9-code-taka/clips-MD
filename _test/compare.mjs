import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { Defuddle } from "defuddle/node";
import { extract as extractus } from "@extractus/article-extractor";

import { EXT, TEST } from "./env.mjs";
const files = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"];
const code = files.map((f) => fs.readFileSync(path.join(EXT, f), "utf8"));
const urls = JSON.parse(fs.readFileSync(path.join(TEST, "bench-urls.json"), "utf8"));
const outDir = path.join(TEST, "html");
fs.mkdirSync(outDir, { recursive: true });

const textOf = (html) => {
  try { return new JSDOM(html).window.document.body.textContent.replace(/\s+/g, " ").trim(); } catch (e) { return ""; }
};
const mdText = (md) => md
  .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
  .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
  .replace(/[#>*_`|]+/g, " ")
  .replace(/\s+/g, " ").trim();

for (let i = 0; i < urls.length; i += 1) {
  const url = urls[i];
  let html = "";
  try {
    const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36", "accept-language": "zh-TW,zh;q=0.9,en;q=0.8" } });
    html = await res.text();
  } catch (e) { console.log(url, "FETCH-ERR"); continue; }
  fs.writeFileSync(path.join(outDir, i + ".html"), html);

  const row = { url: url.slice(0, 48), html: html.length };

  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  for (const c of code) dom.window.eval(c);
  let t0 = Date.now();
  let ours = "";
  try { ours = dom.window.Clipper.extract(dom.window.document, url, { links: "none" }).markdown; } catch (e) { ours = ""; }
  row.ours = mdText(ours).length;
  row.oursMs = Date.now() - t0;

  t0 = Date.now();
  let def = "";
  try {
    const res = await Defuddle(new JSDOM(html, { url }).window.document, url);
    def = textOf(res.content || "");
  } catch (e) { def = "ERR: " + String(e).slice(0, 40); }
  row.defuddle = String(def).length;
  row.defMs = Date.now() - t0;

  t0 = Date.now();
  let ext = "";
  try {
    const art = await extractus(html, url);
    ext = textOf((art && art.content) || "");
  } catch (e) { ext = "ERR: " + String(e).slice(0, 40); }
  row.extractus = String(ext).length;
  row.extMs = Date.now() - t0;

  console.log(JSON.stringify(row));
}