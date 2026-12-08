import { JSDOM, VirtualConsole } from "jsdom";
import { EXT } from "./env.mjs";

const vc = new VirtualConsole();
import fs from "node:fs";
import path from "node:path";

const CODE = ["expand.js", "vendor/readability.js", "vendor/turndown.js", "extractor.js"];

let failed = 0;
function check(name, ok, detail) {
  if (ok) { console.log("PASS  " + name); return; }
  failed += 1;
  console.log("FAIL  " + name + (detail ? "  — " + detail : ""));
}

function load(html, url) {
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  for (const f of CODE) dom.window.eval(fs.readFileSync(path.join(EXT, f), "utf8"));
  return dom.window;
}

function extract(html, url, opts) {
  const w = load(html, url);
  return w.Clipper.extract(w.document, url, opts || { links: "none" });
}

const filler = "前言段落。".repeat(60);
const wrap = (body, head) => `<!doctype html><html lang="zh-TW"><head><title>T</title>${head || ""}</head><body><main><p>${filler}</p>${body}</main></body></html>`;

// 1. manifest 契約
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));
const perms = (manifest.permissions || []).slice().sort().join(",");
check("manifest 權限固定（含 debugger 取快取）", perms === "activeTab,debugger,downloads,offscreen,scripting,storage", perms);
check("manifest 沒有 host_permissions", !manifest.host_permissions, JSON.stringify(manifest.host_permissions));
check("manifest 沒有常駐 content_scripts", !manifest.content_scripts);
check("background 是 service worker", manifest.background?.service_worker === "background.js");
const refs = [manifest.background?.service_worker, manifest.action?.default_popup, manifest.options_page, ...Object.values(manifest.icons || {})].filter(Boolean);
const missing = refs.filter((f) => !fs.existsSync(path.join(EXT, f)));
check("manifest 引用的檔案都存在", missing.length === 0, missing.join(", "));

// 2. 不得有網路或動態執行
const jsFiles = fs.readdirSync(EXT).filter((f) => f.endsWith(".js"));
const banned = [];
for (const f of jsFiles) {
  const text = fs.readFileSync(path.join(EXT, f), "utf8");
  for (const needle of ["fetch(", "XMLHttpRequest", "eval(", "new Function"]) {
    if (text.includes(needle)) banned.push(f + ":" + needle);
  }
}
check("擴充不使用網路與動態執行", banned.length === 0, banned.join(", "));

// 3. 表格正規化
const headerless = extract(wrap("<table><tr><td>職業</td><td>86等狂戰</td></tr><tr><td>防禦</td><td>-202</td></tr></table>"), "https://e.com/a").markdown;
check("無表頭表格補上分隔列", /\|\s*職業\s*\|.*\n\|\s*---\s*\|/.test(headerless), headerless.slice(0, 80));
const layout = extract(wrap("<table><tr><td><h3>版面標題</h3><p>版面內容</p></td></tr></table>"), "https://e.com/a").markdown;
check("單欄版面表保留標題結構", /### 版面標題|版面標題/.test(layout) && !/\|\s*---\s*\|/.test(layout));

// 4. 雜訊過濾
const noisy = extract(wrap(
  '<p><a href="javascript:;">10</a> <a href="javascript:location.href=x">上一篇</a></p>' +
  '<p>板務人員：<a href="https://home.gamer.com.tw/u"><img src="https://avatar2.bahamut.com.tw/avataruserpic/u_s.png"></a></p>' +
  '<ul><li>IP 位置</li><li>發文時間</li></ul>' +
  '<p><a href="https://other.example/x">外部連結</a> <img src="https://truth.bahamut.com.tw/ok.PNG" alt="內容圖"></p>'
), "https://e.com/a", { links: "none", images: "keep" }).markdown;
check("假連結與樣板行被清掉", !/javascript:|上一篇|板務人員|IP 位置|發文時間|^10$/m.test(noisy), noisy.match(/javascript:|上一篇|板務人員|IP 位置|發文時間|^10$/m)?.[0]);
check("頭像圖被清掉", !/avataruserpic/.test(noisy));
check("正文圖片保留", /!\[內容圖\]\(https:\/\/truth\.bahamut\.com\.tw\/ok\.PNG\)/.test(noisy));
check("外部連結預設只留文字", /外部連結/.test(noisy) && !/\]\(https:\/\/other\.example/.test(noisy));

// 4b. 行內清單列
const rowHtml = wrap('<div class="list">' + Array.from({ length: 6 }, (_, i) =>
  '<a class="row" href="https://e.com/r/' + i + '"><span class="id">' + i + '</span>地名' + i + '<span class="muted">Lv 1</span></a>'
).join("") + '</div>');
const rowMd = extract(rowHtml, "https://e.com/a", { links: "none", rules: { include: ".list" } }).markdown;
const rowLines = rowMd.split("\n").filter((line) => /地名\d/.test(line));
check("行內清單列一列一行", rowLines.length === 6, "lines=" + rowLines.length + " / " + JSON.stringify(rowLines.slice(0, 2)));

// 4c. 文字合併
{
  const w = load(wrap('<div class="body"><p>☆</p><p>[聖物卡] 高爾夫球 材料 1 種</p><p>☆</p><p>[聖物卡] 高爾夫球 材料 1 種</p><p>[聖物卡] 潘朵拉的藥水 材料 1 種</p></div>'), "https://e.com/a");
  const out = w.Clipper.extract(w.document, "https://e.com/a", { links: "none", rules: { include: ".body" } });
  const golf = (out.markdown.match(/高爾夫球/g) || []).length;
  check("重複區塊只留一條", golf === 1 && /潘朵拉/.test(out.markdown) && out.meta.merged >= 1, "golf=" + golf + " merged=" + out.meta.merged);
}
{
  const w = load(wrap('<div class="body"><table><tr><td>職業</td><td>A</td></tr><tr><td>職業</td><td>A</td></tr></table></div>'), "https://e.com/a");
  const out = w.Clipper.extract(w.document, "https://e.com/a", { links: "none", rules: { include: ".body" } });
  check("相同表格列不會被合併掉", (out.markdown.match(/職業/g) || []).length >= 2, out.markdown.slice(0, 80));
}

{
  const rows = ["162954", "171271", "173948", "176844"].map((id, i) =>
    '<p>' + id + '真埃斯卡洛斯盔甲材料 ' + (i % 2 + 1) + ' 種</p>').join("");
  const w = load(wrap('<div class="body">' + rows + '</div>'), "https://e.com/a");
  const out = w.Clipper.extract(w.document, "https://e.com/a", { links: "none", rules: { include: ".body" } });
  const hits = (out.markdown.match(/真埃斯卡洛斯盔甲/g) || []).length;
  check("同名的列只留一條（編號不同也算重複）", hits === 1, "hits=" + hits + " merged=" + out.meta.merged);
}
{
  const w = load(wrap('<a class="row" href="#1"><span class="id">162954</span><img src="https://e.com/a.png" alt=""><span>真埃斯卡洛斯盔甲</span></a>' +
    '<a class="row" href="#2"><span class="id">171271</span><img src="https://e.com/b.png" alt=""><span>真埃斯卡洛斯盔甲</span></a>' +
    '<a class="row" href="#3"><span class="id">173948</span><img src="https://e.com/c.png" alt=""><span>真埃斯卡洛斯頭盔</span></a>'), "https://e.com/a");
  const refs = w.Clipper.imageRefs();
  check("同名道具的圖只收一張", refs.length === 2 && /盔甲/.test(refs[0].name) && /頭盔/.test(refs[1].name), JSON.stringify(refs.map(function (r) { return r.name; })));
}

// 5. 圖片政策
const imgHtml = wrap(
  '<p><a href="https://e.com/" title="回首頁"><img src="https://e.com/logo.png" alt="">首頁</a></p>' +
  '<p><img src="https://e.com/icons/boots.png" alt="">鋼鐵長靴</p>'
);
const imgText = extract(imgHtml, "https://e.com/a").markdown;
check("圖片預設只留文字", !/!\[/.test(imgText) && /鋼鐵長靴/.test(imgText) && /首頁/.test(imgText), imgText.slice(-80));
const imgUrl = extract(imgHtml, "https://e.com/a", { links: "none", images: "url" }).markdown;
check("圖片只留網址", !/!\[/.test(imgUrl) && /https:\/\/e\.com\/icons\/boots\.png/.test(imgUrl), imgUrl.slice(-80));
const imgKeep = extract(imgHtml, "https://e.com/a", { links: "none", images: "keep" }).markdown;
check("圖片保留時收斂掉外層連結", /!\[\]\(https:\/\/e\.com\/logo\.png\)首頁/.test(imgKeep) && !/回首頁/.test(imgKeep), imgKeep.slice(-80));

// 6. BAN 規則
const banPage = wrap('<p><img src="https://e.com/a.png" alt=""></p><p>廣告：買東西</p><p>正常段落</p>');
const banOut = extract(banPage, "https://e.com/a", { links: "none", images: "keep", ban: ["![]", "/^廣告/"] }).markdown;
check("BAN 字串與正則都生效", !/!\[/.test(banOut) && !/廣告/.test(banOut) && /正常段落/.test(banOut), banOut.slice(-60));
const siteBanned = extract(banPage, "https://e.com/a", { links: "none", images: "keep", rules: { ban: ["正常"] } }).markdown;
check("逐站 ban 生效且不影響全域", !/正常段落/.test(siteBanned) && /廣告/.test(siteBanned), siteBanned.slice(-60));

// 7. 連結政策三態
const linkHtml = wrap('<p><a href="https://e.com/inner">站內</a> <a href="https://other.example/out">站外</a></p>');
const pNone = extract(linkHtml, "https://e.com/a", { links: "none" }).markdown;
const pSame = extract(linkHtml, "https://e.com/a", { links: "same-site" }).markdown;
const pAll = extract(linkHtml, "https://e.com/a", { links: "all" }).markdown;
check("帶 title 的連結也吃政策", !/\]\(https/.test(extract(wrap('<p><a href="https://other.example/x" title="外部">外連</a></p>'), "https://e.com/a").markdown));
check("links=none 全部拆掉", !/\]\(https/.test(pNone));
check("links=same-site 只留同站", /\]\(https:\/\/e\.com\/inner\)/.test(pSame) && !/other\.example/.test(pSame));
check("links=all 全保留", /other\.example\/out/.test(pAll));

// 8. metadata
const withMeta = extract(wrap("<article><h1>內文</h1><p>" + "正文。".repeat(80) + "</p></article>",
  '<link rel="canonical" href="https://e.com/canonical">' +
  '<meta property="og:site_name" content="範例站">' +
  '<script type="application/ld+json">{"@type":"Article","headline":"LD 標題","datePublished":"2026-12-01T08:00:00+08:00","author":{"name":"王小明"}}</script>'), "https://e.com/a");
check("JSON-LD 作者與日期", withMeta.meta.byline === "王小明" && withMeta.meta.publishedTime.startsWith("2026-12-01"));
check("canonical 被抓到", withMeta.meta.canonical === "https://e.com/canonical");

// 9. 逐站規則
const rulePage = wrap('<div class="junk">廣告區塊</div><div class="body"><p>真正內容</p></div>');
const inc = extract(rulePage, "https://e.com/a", { links: "none", rules: { include: ".body" } });
check("include 規則生效", inc.meta.mode === "rules" && /真正內容/.test(inc.markdown) && !/廣告區塊/.test(inc.markdown), inc.meta.mode);
const exc = extract(rulePage, "https://e.com/a", { links: "none", rules: { exclude: [".junk"] } });
check("exclude 規則生效", !/廣告區塊/.test(exc.markdown) && /真正內容/.test(exc.markdown));

// 10. 展開：動作與等待
{
  const w = load(wrap('<button id="b">產生內容</button>'), "https://e.com/a");
  w.eval('document.getElementById("b").addEventListener("click", () => { const d = document.createElement("div"); d.className = "done"; d.textContent = "展開完成"; document.querySelector("main").appendChild(d); })');
  const info = await w.ClipperExpand.run({ maxMs: 3000, actions: [{ click: "#b" }, { wait: 100 }] });
  check("actions 點擊後內容出現", /展開完成/.test(w.document.body.textContent) && info.ms < 2000, "ms=" + info.ms);
  check("完成後提示層移除", w.document.querySelectorAll('div[style*="2147483647"]').length === 0);
}
{
  const w = load(wrap(""), "https://e.com/a");
  const miss = await w.ClipperExpand.run({ maxMs: 700, waitFor: ".never" });
  check("waitFor 逾時會收手", miss.waited === false && miss.ms < 1200, "ms=" + miss.ms);
}
{
  // 模擬 lmwiki：點一次就整段重繪（節點全部換新），收合的區塊沒有列、展開後才有
  const w = load(wrap('<div id="list"></div><div class="qty"><button type="button">+</button><button type="button" aria-label="增加數量">+</button></div>'), "https://e.com/a");
  w.eval(`window.__clicks = 0; window.__qty = 0; window.__folded = {};
for (let i = 0; i < 12; i += 1) window.__folded["k" + i] = true;
window.render = () => {
  document.getElementById("list").innerHTML = Object.keys(window.__folded).map((k, i) => {
    const folded = window.__folded[k];
    const rows = folded ? "" : '<div class="row">分區內容</div>';
    return '<section class="gsec' + (folded ? " folded" : "") + '"><h3 data-lfold="' + k + '" data-open="' + (!folded) + '" title="點一下收合或展開">' +
      "<span>分區" + i + "</span><small>3 筆</small>" +
      '<button type="button" class="gfold" aria-expanded="' + (!folded) + '" aria-label="收合或展開 分區' + i + '">' + (folded ? "+" : "−") + "</button></h3>" + rows + "</section>";
  }).join("");
};
document.querySelectorAll(".qty button").forEach((b) => b.addEventListener("click", () => { window.__qty += 1; }));
document.addEventListener("click", (e) => {
  const h = e.target.closest("[data-lfold]");
  if (!h) return;
  window.__clicks += 1;
  window.__folded[h.dataset.lfold] = !window.__folded[h.dataset.lfold];
  window.render();
});
window.render();`);
  await w.ClipperExpand.run({ maxMs: 8000 });
  const openCount = w.document.querySelectorAll('section.gsec:not(.folded)').length;
  check("符號收合鈕會點開（站方每次重繪）", openCount === 12, "open=" + openCount);
  check("不會把已展開的再點回去", w.__clicks === 12, "clicks=" + w.__clicks);
  check("展開後內容留在頁面上", (w.document.querySelectorAll(".row").length === 12));
  check("數量加減鈕不會被誤點", w.__qty === 0, "qty=" + w.__qty);
}

{
  // 分區要先全部開完，才輪到「顯示更多」——否則一個大分區會把時間吃光
  const w = load(wrap('<div id="list"></div>'), "https://e.com/a");
  w.eval(`window.__order = []; window.__rows = [0,0,0]; window.__open = [false,false,false];
window.render = () => {
  document.getElementById("list").innerHTML = [0,1,2].map((i) => {
    const open = window.__open[i];
    const rows = open ? Array.from({ length: window.__rows[i] }, (_, k) => '<div class="r">列' + i + "-" + k + "</div>").join("") : "";
    const more = open ? '<button type="button" class="more" data-i="' + i + '">顯示更多（再 3 筆）</button>' : "";
    return '<section class="gsec' + (open ? "" : " folded") + '"><h3 data-lfold="s' + i + '" data-open="' + open + '"><span>分區' + i +
      '</span><button type="button" class="gfold" aria-expanded="' + open + '">' + (open ? "−" : "+") + "</button></h3>" + rows + more + "</section>";
  }).join("");
};
document.addEventListener("click", (e) => {
  const f = e.target.closest("button.gfold");
  if (f) { const i = +f.closest("[data-lfold]").dataset.lfold.slice(1); window.__order.push("fold"); window.__open[i] = !window.__open[i]; window.render(); return; }
  const m = e.target.closest("button.more");
  if (m) { const i = +m.dataset.i; window.__order.push("more"); window.__rows[i] += 3; window.render(); }
});
window.render();`);
  await w.ClipperExpand.run({ maxMs: 3000 });
  const order = w.__order;
  const firstMore = order.indexOf("more");
  const lastFold = order.lastIndexOf("fold");
  check("先開完分區才載入更多", firstMore === -1 || firstMore > lastFold, JSON.stringify(order.slice(0, 8)));
  check("顯示更多有被點", order.filter((k) => k === "more").length >= 3, "more=" + order.filter((k) => k === "more").length);
  check("分區全部開啟", w.document.querySelectorAll("section.gsec:not(.folded)").length === 3);
}

// 11. 圖片
{
  const w = load(wrap("<p>圖</p>"), "https://e.com/a");
  const used = new Set();
  const a = w.Clipper.imageName("https://x/icons/iron_boots.png?v=1", used);
  const b = w.Clipper.imageName("https://x/icons/iron_boots.png?v=2", used);
  const c = w.Clipper.imageName("https://x/a/b/怪 名.webp", used);
  check("圖片檔名去重", a === "iron_boots.png" && b === "iron_boots-2.png", a + " / " + b);
  check("圖片檔名清掉空白", c === "怪-名.png", c);
  const list = w.Clipper.collectImages();
  check("沒有 canvas 時收圖不炸", Array.isArray(list) && list.length === 0);
}

{
  const w = load(wrap('<a class="row" href="#item/1"><span class="id">201282</span>' +
    '<img src="https://e.com/icons/x.png" alt=""><span>騎士團單手劍(刻印)</span><span class="muted">材料 4 種</span></a>'), "https://e.com/a");
  const label = w.Clipper.imageLabel(w.document.querySelector("img"));
  check("圖片名稱取道具列", label.indexOf("201282") === 0 && /騎士團單手劍/.test(label), label);
  const named = w.Clipper.imageName(label, new Set());
  check("道具名稱可當檔名", /^201282騎士團單手劍/.test(named) && named.endsWith(".png"), named);
}

// 12. 決定性
const a1 = extract(wrap("<h2>標題</h2><p>內容</p>"), "https://e.com/a").markdown;
const a2 = extract(wrap("<h2>標題</h2><p>內容</p>"), "https://e.com/a").markdown;
check("同一份輸入輸出穩定", a1 === a2);

console.log("");
console.log(failed === 0 ? "ALL PASS" : failed + " FAILED");
process.exit(failed === 0 ? 0 : 1);
