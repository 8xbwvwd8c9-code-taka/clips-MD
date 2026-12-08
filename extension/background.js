"use strict";

const INJECT = ["expand.js", "vendor/readability.js", "vendor/turndown.js", "extractor.js"];
const DEFAULTS = { folder: "", deep: true, links: "none", images: "text", ban: [], budget: 20000, saveImages: false, overwrite: true, rules: {} };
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
    "images: " + q(meta.images),
    "stats: " + q("nodes=" + (meta.nodes || 0) + " body=" + (meta.bodyChars || 0)),
    collected ? "collected: " + q(collected) : null,
    data.savedImages ? "images_saved: " + data.savedImages : null,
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
    args: [!!cfg.deep, cfg.links || "none", siteRules, cfg.images || "text", cfg.ban || [], Number(cfg.budget) || 20000, !!cfg.saveImages],
    func: async (deepCollect, linkPolicy, rules, imagePolicy, ban, budget, wantImages) => {
      let collected = null;
      if (deepCollect && window.ClipperExpand) {
        try {
          const info = await window.ClipperExpand.run({ maxMs: budget, waitFor: rules && rules.waitFor, actions: rules && rules.actions });
          collected = Math.round(info.ms / 100) / 10 + "s/" + info.steps + "步"
            + (info.opened ? "/" + info.opened + "展開" : "")
            + (info.loaded ? "/" + info.loaded + "載入" : "");
        } catch (e) { collected = "failed"; }
      }
      const data = window.Clipper ? window.Clipper.extract(document, location.href, { links: linkPolicy, images: imagePolicy, ban: ban, rules: rules }) : null;
      let images = [];
      if (wantImages && window.Clipper && window.Clipper.collectImages) {
        // lazy 圖要進過視窗才有像素，先像人一樣走一遍（瀏覽器自己發的請求，不是我們另外抓）
        try {
          if (window.ClipperExpand && window.ClipperExpand.scrollThrough) {
            await window.ClipperExpand.scrollThrough(Math.min(8000, Math.round(budget * 0.25)));
          }
          await new Promise((r) => setTimeout(r, 350));
        } catch (e) { /* 走不動就照現有的圖收 */ }
        try { images = window.Clipper.collectImages(); } catch (e) { images = []; }
      }
      return { data, collected, images };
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

async function writeImages(images, folder) {
  if (!images || !images.length) return 0;
  if (!(await ensureOffscreen())) return 0;
  const files = images.map((item) => ({
    path: (folder ? folder + "/" : "") + "images/" + item.name,
    data: item.data,
  }));
  try {
    const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "WRITE_BIN_BATCH", files });
    return res && res.ok ? (res.written || 0) : 0;
  } catch (e) {
    return 0;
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

async function save(data, collected, images) {
  const cfg = await settings();
  const folder = String(cfg.folder || "").replace(/\\/g, "/").split("/").filter((s) => s && s !== "." && s !== "..").join("/");
  const url = effectiveUrl(data);

  let rel = "";
  if (cfg.overwrite) {
    const idx = await clipIndex();
    const hit = idx[url];
    if (hit && hit.folder === folder && hit.rel) rel = hit.rel;
  }
  const newRel = (folder ? folder + "/" : "") + stamp() + "-" + slugify(data.title, data.url) + ".md";
  const reused = !!rel;
  if (!rel) rel = newRel;

  const saved = await writeImages(images, folder);
  const md = toMarkdownFile({ ...data, url, savedImages: saved }, collected);

  const wrote = await writeToFolder(rel, md);
  if (wrote && wrote.ok) {
    if (cfg.overwrite) {
      const idx = await clipIndex();
      idx[url] = { rel: rel, folder: folder };
      try { await chrome.storage.local.set({ clipIndex: idx }); } catch (e) { /* 索引寫不進去只影響下次覆蓋 */ }
    }
    return { name: rel, chars: md.length, where: "folder", saved, overwritten: reused };
  }

  const target = await makeDownloadUrl(md);
  const id = await chrome.downloads.download({
    url: target.url,
    filename: rel,
    conflictAction: "uniquify",
    saveAs: true,
  });
  if (target.blob) pendingUrls.set(id, target);
  return { name: rel, chars: md.length, where: "download", reason: wrote && wrote.error };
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
    const { data, collected, images } = await extractFrom(tab, cfg);
    const out = await save(data, collected, images);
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
