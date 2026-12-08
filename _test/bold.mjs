import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT } from "./env.mjs";
const html = `<html><head><title>t</title></head><body><main><p>${"填充文字。".repeat(60)}</p><table><tr><td>沉默是金**</td><td>[力卡溫](https://lmwiki.net/card/261)</td></tr></table></main></body></html>`;
const dom = new JSDOM(html, { url: "https://lmwiki.net/guide/cgacha", runScripts: "outside-only" });
for (const f of ["vendor/readability.js", "vendor/turndown.js", "extractor.js"]) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));
const out = dom.window.Clipper.extract(dom.window.document, "https://lmwiki.net/guide/cgacha", { links: "none" });
console.log(out.markdown.split("\n").filter(l => l.startsWith("|")).join("\n"));