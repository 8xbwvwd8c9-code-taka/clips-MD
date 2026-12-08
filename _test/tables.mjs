import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT } from "./env.mjs";
const files = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"];
function run(html, url) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only" });
  for (const f of files) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));
  return dom.window.Clipper.extract(dom.window.document, url, { links: "all" });
}
const pad = "前言文字。".repeat(40);
const html = `<!doctype html><html><head><title>表格測試</title></head><body><main><p>${pad}</p>
<h2>無表頭</h2><table><tr><td>職業</td><td>86等狂戰</td></tr><tr><td>防禦</td><td>-202</td></tr></table>
<h2>有 thead</h2><table><thead><tr><th>卡片</th><th>機率</th></tr></thead><tbody><tr><td>食人妖精</td><td>2.11%</td></tr></tbody></table>
<h2>colspan</h2><table><tr><td colspan="2">合併列</td></tr><tr><td>a</td><td>b</td></tr></table>
<h2>單欄（版型表）</h2><table><tr><td>只有一欄</td></tr><tr><td>第二列</td></tr></table>
</main></body></html>`;
const out = run(html, "https://example.com/t");
console.log(out.markdown.split("\n").filter((l) => l.includes("|") || l.includes(" · ")).join("\n"));