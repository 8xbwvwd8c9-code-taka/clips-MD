"use strict";

const INJECT = ["expand.js", "vendor/readability.js", "vendor/turndown.js", "extractor.js"];
const DEFAULTS = { folder: "", deep: true, links: "none", images: "text", ban: [], saveImages: false, overwrite: true, useDebugger: false, mergeDuplicates: true, rules: {} };
const VERSION = chrome.runtime.getManifest().version;

const pendingUrls = new Map();

const pad = (n) => String(n).padStart(2, "0");

function stamp(d = new Date()) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

function localIso(d = new Date()) {
  const off = -d.getTimezoneOffset();
  const abs = Math.abs(off);
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()) + (off >= 0 ? "+" : "-") + pad(Math.floor(abs / 60)) + ":" + pad(abs % 60);
}

function slugify(title, url) {
  let s = String(title || "").normalize("NFKC").replace(/[\\\/\:\*\?"<>|｜]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) {
    try {
      const u = new URL(url);
      s = u.hostname.replace(/^www\./, "") + "-" + (u.pathname.split("/").filter(Boolean).pop() || "page");
    } catch { s = "clip"; }
  }
  return s.replace(/ /g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 70) || "clip";
}

const q = (v) => JSON.stringify(String(v == null ? "" : v));

function toMarkdownFile(data, collected) {
  const meta = data.meta || {};
  const body = String(data.markdown || "").replace(/\r\n/g, "\n").trim();
  const front = [
    "---",
    "title: " + q(data.title),
    "url: " + q(data.url),
    "clipped: " + q(localIso()),
    "site: " + q(meta.siteName),
    "byline: " + q(meta.byline),
    "published: " + q(meta.publishedTime),
    "lang: " + q(meta.lang),
    "chars: " + body.length,
    "clipper: " + q(VERSION),
    "mode: " + q(meta.mode),
    meta.merged ? "merged: " + meta.merged : null,
    "images: " + q(meta.images),
    "stats: " + q("nodes=" + (meta.nodes || 0) + " body=" + (meta.bodyChars || 0)),
    collected ? "collected: " + q(collected) : null,
    data.savedImages ? "images_saved: " + data.savedImages : null,
    data.skippedImages ? "images_skipped: " + data.skippedImages : null,
    "---",
    "",
  ].filter((line) => line !== null).join("\n");
  return front + body + "\n";
}

async function settings() {
  const stored = await chrome.storage.sync.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tab || !tab.id) throw new Error("找不到目前分頁");
  return tab;
}

async function ensureOffscreen() {
  try {
    if (await chrome.offscreen.hasDocument()) return true;
    await chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["BLOBS"],
      justification: "建立 Blob URL 與寫入使用者指定的資料夾",
    });
    return true;
  } catch (e) {
    try { return await chrome.offscreen.hasDocument(); } catch { return false; }
  }
}

async function writeToFolder(path, text) {
  try {
    if (!(await ensureOffscreen())) return { ok: false, error: "no-offscreen" };
    return await chrome.runtime.sendMessage({ target: "offscreen", type: "WRITE", path, text });
  } catch (e) {
    return { ok: false, error: "write-failed" };
  }
}

async function makeDownloadUrl(text) {
  let stillCheap = true;
  try { stillCheap = text.length < 400000; } catch (e) { /* ignore */ }
  if (stillCheap) {
    return { url: "data:text/markdown;charset=utf-8," + encodeURIComponent(text), blob: false };
  }
  try {
    if (await ensureOffscreen()) {
      const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "MAKE_URL", text });
      if (res && res.ok && res.url) return { url: res.url, blob: true };
    }
  } catch (e) { /* 退回 data URL */ }
  return { url: "data:text/markdown;charset=utf-8," + encodeURIComponent(text), blob: false };
}

chrome.downloads.onChanged.addListener((delta) => {
  if (!delta || !delta.state) return;
  if (delta.state.current !== "complete" && delta.state.current !== "interrupted") return;
  const entry = pendingUrls.get(delta.id);
  if (!entry) return;
  pendingUrls.delete(delta.id);
  if (entry.blob) chrome.runtime.sendMessage({ target: "offscreen", type: "REVOKE", url: entry.url }).catch(() => {});
});

const IMAGE_EXT = { "image/webp": ".webp", "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/svg+xml": ".svg", "image/avif": ".avif" };

// 用 CDP 把頁面已經載入的資源原樣讀出來：不重編碼、不對站方發任何請求。
// 只讀「這個分頁的資源樹」裡有的東西——沒載入過的圖一樣沒有。
async function readImagesViaDebugger(tabId, refs) {
  if (!refs || !refs.length) return [];
  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    return [];
  }

  const out = [];
  const used = new Set();
  try {
    await chrome.debugger.sendCommand({ tabId }, "Page.enable", {});
    const tree = await chrome.debugger.sendCommand({ tabId }, "Page.getResourceTree", {});
    const frames = new Map();
    const walk = (node) => {
      if (!node || !node.frame) return;
      for (const r of node.resources || []) frames.set(r.url, { frameId: node.frame.id, mime: r.mimeType || "" });
      for (const child of node.childFrames || []) walk(child);
    };
    walk(tree.frameTree);

    for (const ref of refs) {
      const hit = frames.get(ref.url);
      if (!hit) continue;
      let res = null;
      try {
        res = await chrome.debugger.sendCommand({ tabId }, "Page.getResourceContent", { frameId: hit.frameId, url: ref.url });
      } catch (e) { continue; }
      if (!res || typeof res.content !== "string" || !res.content) continue;
      const data = res.base64Encoded ? res.content : btoa(unescape(encodeURIComponent(res.content)));
      const ext = IMAGE_EXT[hit.mime] || ".png";
      const base = String(ref.name || "image").replace(/\.[a-z0-9]+$/i, "");
      let name = base + ext;
      let n = 2;
      while (used.has(name)) { name = base + "-" + n + ext; n += 1; }
      used.add(name);
      out.push({ name, data });
    }
  } catch (e) {
    /* 讀不到就當沒有 */
  } finally {
    try { await chrome.debugger.detach({ tabId }); } catch (e) { /* 已斷開 */ }
  }
  return out;
}

function rulesFor(host, rules) {
  if (!host || !rules) return null;
  const target = String(host).toLowerCase().replace(/\.+$/, "");
  let best = null;
  let bestLen = -1;
  for (const rawKey of Object.keys(rules)) {
    const key = rawKey.toLowerCase().replace(/^\.+|\.+$/g, "");
    if (!key) continue;
    if ((target === key || target.endsWith("." + key)) && key.length > bestLen) {
      best = rules[rawKey];
      bestLen = key.length;
    }
  }
  return best;
}

async function extractFrom(tab, cfg) {
  const tabId = tab.id;
  let host = "";
  try { host = new URL(tab.url).hostname; } catch (e) { host = ""; }
  const siteRules = rulesFor(host, cfg.rules);

  await chrome.scripting.executeScript({ target: { tabId }, files: INJECT });
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    args: [!!cfg.deep, cfg.links || "none", siteRules, cfg.images || "text", cfg.ban || [], !!cfg.saveImages, !!cfg.useDebugger, cfg.mergeDuplicates !== false],
    func: async (deepCollect, linkPolicy, rules, imagePolicy, ban, wantImages, debugImages, mergeDup) => {
      let collected = null;
      if (deepCollect && window.ClipperExpand) {
        try {
          const info = await window.ClipperExpand.run({ waitFor: rules && rules.waitFor, actions: rules && rules.actions });
          collected = Math.round(info.ms / 100) / 10 + "s/" + info.steps + "步"
            + (info.opened ? "/" + info.opened + "展開" : "")
            + (info.loaded ? "/" + info.loaded + "載入" : "");
        } catch (e) { collected = "failed"; }
      }
      const data = window.Clipper ? window.Clipper.extract(document, location.href, { links: linkPolicy, images: imagePolicy, ban: ban, merge: mergeDup, rules: rules }) : null;

      let refs = [];
      if (wantImages) {
        // lazy 圖要進過視窗才有東西可讀，先像人一樣走一遍（請求是瀏覽器自己發的）
        try {
          if (window.ClipperExpand && window.ClipperExpand.scrollThrough) await window.ClipperExpand.scrollThrough(20000);
          await new Promise((r) => setTimeout(r, 400));
        } catch (e) { /* 走不動就照現有的收 */ }
        try { if (window.Clipper && window.Clipper.imageRefs) refs = window.Clipper.imageRefs(); } catch (e) { refs = []; }
      }
      return { data, collected, refs };
    },
  });

  const out = res && res.result;
  if (!out || !out.data || !out.data.markdown) throw new Error("這頁抽不出內容");
  if (out.data.markdown.length < 40) throw new Error("這頁正文太短，可能不是文章頁");
  return out;
}

function effectiveUrl(data) {
  const canonical = data.meta && data.meta.canonical;
  if (!canonical) return data.url;
  try {
    const next = new URL(canonical, data.url);
    if (next.hostname === new URL(data.url).hostname) return next.href;
  } catch (e) { /* 保留原網址 */ }
  return data.url;
}

async function existingImages(names, dir) {
  if (!names.length) return new Set();
  try {
    if (!(await ensureOffscreen())) return new Set();
    const res = await chrome.runtime.sendMessage({
      target: "offscreen",
      type: "EXISTS",
      dir: dir,
      names,
    });
    return new Set(res && res.ok ? res.have : []);
  } catch (e) {
    return new Set();
  }
}

// 先把「資料夾裡已經有的圖」排除，只處理缺的——重剪同一頁時不再重讀、重存一遍。
async function collectImageFiles(tabId, refs, cfg, dir) {
  // 除錯器模式拿的是原始位元組（例如 APNG 會保留動畫），值得覆蓋掉先前存過的靜態版本
  const have = cfg.useDebugger ? new Set() : await existingImages(refs.map((r) => r.name), dir);
  const missing = refs.filter((r) => !have.has(r.name));
  const skipped = refs.length - missing.length;
  if (!missing.length) return { files: [], skipped: skipped };

  if (cfg.useDebugger) {
    const files = await readImagesViaDebugger(tabId, missing);
    return { files: files, skipped: refs.length - files.length };
  }

  // 一批一批跟頁面要，別一次把幾百張 base64 拉回來
  const byUrl = new Map();
  const urls = missing.map((r) => r.url);
  for (let i = 0; i < urls.length; i += 150) {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      args: [urls.slice(i, i + 150)],
      func: (batch) => (window.Clipper && window.Clipper.encodeImages ? window.Clipper.encodeImages(batch) : []),
    });
    for (const item of (res && res.result) || []) byUrl.set(item.url, item.data);
  }
  const files = missing.filter((r) => byUrl.has(r.url)).map((r) => ({ name: r.name, data: byUrl.get(r.url) }));
  return { files: files, skipped: refs.length - files.length };
}

async function readExisting(rel) {
  try {
    if (!(await ensureOffscreen())) return "";
    const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "READ", path: rel });
    return res && res.ok ? String(res.text || "") : "";
  } catch (e) {
    return "";
  }
}

function bodyOf(md) {
  const m = /^---\n[\s\S]*?\n---\n/.exec(String(md || ""));
  return m ? md.slice(m[0].length) : md;
}

async function writeImages(images, dir) {
  if (!images || !images.length) return 0;
  if (!(await ensureOffscreen())) return 0;
  const files = images.map((item) => ({
    path: (dir ? dir + "/" : "") + item.name,
    data: item.data,
  }));
  // 一次送 40 張，別把上千張 base64 塞進同一個訊息（記憶體尖峰會很可觀）
  let written = 0;
  for (let i = 0; i < files.length; i += 40) {
    try {
      const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "WRITE_BIN_BATCH", files: files.slice(i, i + 40) });
      if (!res || !res.ok) break;
      written += res.written || 0;
    } catch (e) {
      break;
    }
  }
  return written;
}

async function findNoteByUrl(folder, url) {
  try {
    if (!(await ensureOffscreen())) return "";
    const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "FIND_NOTE", folder: folder, url: url });
    return res && res.ok ? String(res.name || "") : "";
  } catch (e) {
    return "";
  }
}

async function clipIndex() {
  try {
    const data = await chrome.storage.local.get({ clipIndex: {} });
    return data.clipIndex || {};
  } catch (e) {
    return {};
  }
}

function normalizeFolder(value) {
  return String(value || "").replace(/\\/g, "/").split("/").filter((s) => s && s !== "." && s !== "..").join("/");
}

// 先算出這份筆記會叫什麼，圖片才有自己的資料夾可以放（<筆記檔名不含 .md>/）
async function resolveTarget(data, cfg) {
  const folder = normalizeFolder(cfg.folder);
  const url = effectiveUrl(data);
  let rel = "";
  if (cfg.overwrite) {
    const idx = await clipIndex();
    const hit = idx[url];
    if (hit && hit.folder === folder && hit.rel) rel = hit.rel;
    if (!rel) {
      // 索引不一定還在（換資料夾、清資料、寫入失敗）——直接翻資料夾，找 front matter 裡同一個 url 的筆記
      const found = await findNoteByUrl(folder, url);
      if (found) rel = folder ? folder + "/" + found : found;
    }
  }
  const reused = !!rel;
  if (!rel) rel = (folder ? folder + "/" : "") + stamp() + "-" + slugify(data.title, data.url) + ".md";
  return { url: url, folder: folder, rel: rel, reused: reused, dir: rel.replace(/\.md$/i, "") };
}

async function save(data, collected, imageInfo, dest) {
  const cfg = await settings();
  const info = imageInfo || { files: [], skipped: 0 };
  const saved = await writeImages(info.files, dest.dir);
  const md = toMarkdownFile({ ...data, url: dest.url, savedImages: saved, skippedImages: info.skipped }, collected);

  if (dest.reused) {
    // 同頁重剪：新的正文比舊的還少就保留舊檔，別把已經抓到的內容蓋掉
    const old = await readExisting(dest.rel);
    if (old && bodyOf(old).trim().length > bodyOf(md).trim().length) {
      return { name: dest.rel, chars: old.length, where: "folder", saved: saved, skipped: info.skipped, overwritten: true, kept: true };
    }
  }

  const wrote = await writeToFolder(dest.rel, md);
  if (wrote && wrote.ok) {
    if (cfg.overwrite) {
      const idx = await clipIndex();
      idx[dest.url] = { rel: dest.rel, folder: dest.folder };
      try { await chrome.storage.local.set({ clipIndex: idx }); } catch (e) { /* 索引寫不進去只影響下次覆蓋 */ }
    }
    return { name: dest.rel, chars: md.length, where: "folder", saved, overwritten: dest.reused };
  }

  const target = await makeDownloadUrl(md);
  const id = await chrome.downloads.download({
    url: target.url,
    filename: dest.rel,
    conflictAction: "uniquify",
    saveAs: true,
  });
  if (target.blob) pendingUrls.set(id, target);
  return { name: dest.rel, chars: md.length, where: "download", reason: wrote && wrote.error };
}

function badge(text, color) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 2500);
}

async function pill(tabId, text, kind) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      args: [text, kind],
      func: (message, tone) => {
        const host = document.createElement("div");
        host.style.cssText = "position:fixed;z-index:2147483647;left:50%;bottom:24px;transform:translateX(-50%);width:0;height:0";
        document.documentElement.appendChild(host);
        const root = host.attachShadow({ mode: "open" });
        const box = document.createElement("div");
        const bad = tone === "error";
        box.style.cssText = "font:13px/1.55 -apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC',sans-serif;padding:9px 15px;border-radius:12px;box-shadow:0 10px 28px rgba(0,0,0,.3);white-space:pre-wrap;max-width:70vw;background:" + (bad ? "#fee2e2" : "#1c1917") + ";color:" + (bad ? "#991b1b" : "#fafaf9");
        box.textContent = message;
        root.appendChild(box);
        setTimeout(() => host.remove(), bad ? 6000 : 3200);
      },
    });
  } catch (e) { /* 受保護頁面無法顯示，靠 badge */ }
}

async function clip(tab) {
  const tabId = tab.id;
  try {
    const cfg = await settings();
    if (cfg.deep) badge("...", "#57534e");
    const { data, collected, refs } = await extractFrom(tab, cfg);
    const dest = await resolveTarget(data, cfg);
    const imageInfo = cfg.saveImages && refs && refs.length ? await collectImageFiles(tabId, refs, cfg, dest.dir) : null;
    const out = await save(data, collected, imageInfo, dest);
    badge("OK", "#059669");
    const where = out.where === "folder" ? "已寫入資料夾" : "已下載";
    const why = out.where === "folder" ? "" : out.reason === "no-folder" ? "（未設定資料夾）" : out.reason === "no-permission" ? "（資料夾授權失效，到設定按「重新授權」）" : out.reason ? "（" + out.reason + "）" : "";
    pill(tabId, where + why + "：" + out.name + "\n" + out.chars + " 字" + (collected ? " · 收集 " + collected : "") + (out.saved ? " · 圖 " + out.saved + " 張" : ""), "ok");
    return { ok: true, ...out, collected };
  } catch (e) {
    const message = (e && e.message) || String(e);
    badge("!", "#dc2626");
    pill(tabId, message, "error");
    return { ok: false, error: message };
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "clip-page") return;
  try {
    const tab = await activeTab();
    await clip(tab);
  } catch (e) { /* 沒有可用分頁 */ }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== "object" || msg.target === "offscreen") return;
  if (msg.type === "CLIP_ACTIVE") {
    (async () => {
      try {
        const tab = await activeTab();
        sendResponse(await clip(tab));
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
    })();
    return true;
  }
  if (msg.type === "GET_SETTINGS") {
    settings().then((s) => sendResponse({ ok: true, settings: s }));
    return true;
  }
  if (msg.type === "SAVE_SETTINGS") {
    chrome.storage.sync.set(msg.settings || {}).then(() => sendResponse({ ok: true }));
    return true;
  }
});
