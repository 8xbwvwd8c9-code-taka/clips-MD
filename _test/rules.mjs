import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT } from "./env.mjs";
const files = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"];

function run(html, url, opts) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  for (const f of files) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));
  return dom.window.Clipper.extract(dom.window.document, url, opts);
}

const page = `<!doctype html><html lang="zh-TW"><head><title>頁面標題</title>
<link rel="canonical" href="https://example.com/canonical-path">
<meta property="og:site_name" content="範例站">
<script type="application/ld+json">{"@type":"Article","headline":"JSON-LD 標題","datePublished":"2026-12-01T08:00:00+08:00","author":{"name":"王小明"}}</script>
</head><body><div class="junk">贊助推薦 廣告區塊</div>
<article class="post-body"><h1>正文開始</h1><p>${"這是正文內容。".repeat(30)}</p></article>
<div class="junk2">側欄熱門文章</div></body></html>`;

console.log("--- 無規則 ---");
const plain = run(page, "https://example.com/page?utm=1");
console.log("mode:", plain.meta.mode, "| title:", plain.title, "| author:", plain.meta.byline, "| published:", plain.meta.publishedTime);
console.log("canonical:", plain.meta.canonical);
console.log("含廣告字樣:", /贊助推薦/.test(plain.markdown), "| 含側欄:", /側欄熱門/.test(plain.markdown));

console.log("--- include 規則 ---");
const inc = run(page, "https://example.com/page", { rules: { include: ".post-body" }, links: "none" });
console.log("mode:", inc.meta.mode, "| 含廣告:", /贊助推薦/.test(inc.markdown), "| 含正文:", /正文開始/.test(inc.markdown));

console.log("--- exclude 規則 ---");
const exc = run(page, "https://example.com/page", { rules: { exclude: [".junk", ".junk2"] }, links: "none" });
console.log("含廣告:", /贊助推薦/.test(exc.markdown), "| 含側欄:", /側欄熱門/.test(exc.markdown), "| 含正文:", /正文開始/.test(exc.markdown));