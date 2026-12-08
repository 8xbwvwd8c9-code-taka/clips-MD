import { JSDOM, VirtualConsole } from "jsdom";
import fs from "node:fs";
const vc = new VirtualConsole();
const errs = [];
vc.on("jsdomError", (e) => errs.push(String(e.message || e).slice(0, 120)));
vc.on("error", (m) => errs.push("console.error: " + String(m).slice(0, 120)));
const html = await (await fetch("https://lmwiki.net/search/land")).text();
const dom = new JSDOM(html, {
  url: "https://lmwiki.net/search/land",
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
  virtualConsole: vc,
});
const w = dom.window;
await new Promise((r) => setTimeout(r, 4000));
const secs = [...w.document.querySelectorAll("section.gsec")];
console.log("sections:", secs.length, "| rows before:", w.document.querySelectorAll("section.gsec table tbody tr").length);
const btn = w.document.querySelector("button.gfold");
console.log("button:", btn && btn.outerHTML.slice(0, 120));
if (btn) btn.click();
await new Promise((r) => setTimeout(r, 1200));
const sec2 = w.document.querySelector("section.gsec");
console.log("after click -> folded class:", sec2 && sec2.className, "| rows now:", w.document.querySelectorAll("section.gsec table tbody tr").length);
console.log("errors:", JSON.stringify(errs.slice(0, 5)));