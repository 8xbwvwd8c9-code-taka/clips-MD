import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { EXT } from "./env.mjs";
const html = `<html><head><title>t</title></head><body><main><h1>H</h1><p>hello world <a href="/rel/path">link</a></p><p><img src="img/a.png" alt="pic"></p></main></body></html>`;
const dom = new JSDOM(html, { url: "https://example.com/dir/page", runScripts: "outside-only" });
for (const f of ["vendor/readability.js", "vendor/turndown.js", "extractor.js"]) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));
const out = dom.window.Clipper.extract(dom.window.document, "https://example.com/dir/page");
console.log(out.markdown);