import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT, TEST } from "./env.mjs";
const html = fs.readFileSync(path.join(TEST, "fixture.html"), "utf8");
const dom = new JSDOM(html, { url: "https://forum.gamer.com.tw/C.php?bsn=25908&sn=1041", runScripts: "outside-only" });
for (const f of ["vendor/readability.js", "vendor/turndown.js", "extractor.js"]) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));
const out = dom.window.Clipper.extract(dom.window.document, dom.window.document.baseURI);
console.log(out.markdown);