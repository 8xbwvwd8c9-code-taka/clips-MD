import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT } from "./env.mjs";
const files = ["vendor/readability.js", "vendor/turndown.js", "extractor.js"];
const code = files.map((f) => fs.readFileSync(path.join(EXT, f), "utf8"));
const blocks = [];
for (let i = 0; i < 2200; i += 1) {
  blocks.push("<h3>區塊 " + i + "</h3><p>" + ("這是測試段落，用來量測大型 DOM 的轉換時間。".repeat(8)) + "</p><table><tr><td>卡片</td><td>機率</td></tr><tr><td>食人妖精</td><td>2.11%</td></tr></table>");
}
const html = "<!doctype html><html><body><main>" + blocks.join("") + "</main></body></html>";
const dom = new JSDOM(html, { url: "https://example.com/big", runScripts: "outside-only" });
for (const c of code) dom.window.eval(c);
const t0 = Date.now();
const out = dom.window.Clipper.extract(dom.window.document, "https://example.com/big", { links: "none" });
console.log("nodes:", out.meta.nodes, "html KB:", Math.round(html.length / 1024), "md chars:", out.meta.chars, "ms:", Date.now() - t0, "mode:", out.meta.mode);