import { JSDOM } from "jsdom";
import fs from "node:fs";
const html = `<!doctype html><html><body><main><div id="list"></div><div class="qty"><button type="button">+</button></div></main></body></html>`;
const dom = new JSDOM(html, { url: "https://e.com/a", runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
w.eval(fs.readFileSync("../extension/expand.js", "utf8"));
w.eval(`window.__clicks = 0; window.__folded = {};
for (let i = 0; i < 12; i += 1) window.__folded["k" + i] = true;
window.render = () => {
  document.getElementById("list").innerHTML = Object.keys(window.__folded).map((k, i) => {
    const folded = window.__folded[k];
    return '<section class="gsec' + (folded ? " folded" : "") + '"><h3 data-lfold="' + k + '" data-open="' + (!folded) + '"><span>分區' + i + '</span><button type="button" class="gfold" aria-expanded="' + (!folded) + '" aria-label="收合或展開 分區' + i + '">' + (folded ? "+" : "−") + "</button></h3></section>";
  }).join("");
};
document.addEventListener("click", (e) => { const h = e.target.closest("[data-lfold]"); if (!h) return; window.__clicks += 1; window.__folded[h.dataset.lfold] = !window.__folded[h.dataset.lfold]; window.render(); });
window.render();`);
console.log("sections:", w.document.querySelectorAll("section.gsec").length);
const btn = w.document.querySelector("button.gfold");
console.log("btn:", btn && btn.outerHTML);
btn.click();
console.log("clicks after manual:", w.__clicks, "| open:", w.document.querySelectorAll("section.gsec:not(.folded)").length);
const info = await w.ClipperExpand.run({ maxMs: 6000 });
console.log("run:", JSON.stringify(info), "| clicks:", w.__clicks, "| open:", w.document.querySelectorAll("section.gsec:not(.folded)").length);