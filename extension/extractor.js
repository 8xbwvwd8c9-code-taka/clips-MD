(function (global) {
  "use strict";

  const BOILERPLATE = [
    "nav", "header", "footer", "aside", "form", "button", "script", "style", "noscript", "iframe", "svg",
    "[role='navigation']", "[role='banner']", "[role='contentinfo']", "[aria-hidden='true']",
    ".sidebar", "#sidebar", ".side", ".menu", ".navbar", ".nav", "#nav",
    ".breadcrumb", ".breadcrumbs", "#breadcrumbs",
    ".ad", ".ads", ".advert", ".advertisement", "#ad", ".sponsor", ".sponsored",
    ".share", ".sharing", ".social", ".social-links", "#social",
    ".newsletter", ".subscribe", ".cookie", ".cookies", "#cookie", ".grecaptcha-badge",
    ".modal", ".popup", ".overlay", "#modal", "#comments", ".comments", ".comment-list",
  ];
  const BOILERPLATE_SEL = BOILERPLATE.join(",");
  const SKIP_PROTO = /^(?:data:|blob:|javascript:|mailto:|tel:|#)/i;
  const JUNK_IMAGE = /avataruserpic|\/avatar|\/emotion|\/emoticon|\/sprite|spacer\.gif|pixel\.gif|\/1x1|analytics|doubleclick/i;
  const JUNK_WORDS = /(上一篇|下一篇|分享|檢舉|收藏|追蹤|訂閱|回列表|返回列表|樓主|電梯直達|板務人員|水桶名單|作品介紹|IP ?位置|發文時間|關閉圖片影片)/g;
  const JUNK_EXACT = /^(?:板務人員[:：]?|水桶名單|作品介紹|分享|檢舉|收藏|追蹤|訂閱|上一篇|下一篇|回列表|返回列表|關閉圖片影片|IP ?位置|發文時間|電梯直達|樓主|設定|發文|回覆|引言|編輯)$/;
  const LINK_RE = /(?<!!)\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
  const IMG_LINK_RE = /\[\s*(!\[[^\]]*\]\((?:[^()\s]|\([^()\s]*\))+\))\s*([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))+(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
  const BAD_LINK_RE = /\[([^\]]*)\]\(\s*(?:javascript:(?:[^()]|\([^()]*\))*|#|data:(?:[^()]|\([^()]*\))*)\s*\)/gi;
  const BAD_IMG_RE = /!\[[^\]]*\]\(\s*(?:data:|about:)(?:[^()]|\([^()]*\))*\s*\)/gi;
  const IMG_RE = /!\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;

  function cleanTitle(doc) {
    const og = doc.querySelector('meta[property="og:title"]');
    return ((og && og.getAttribute("content")) || doc.title || "").replace(/\s+/g, " ").trim();
  }

  function textLength(el) {
    if (!el) return 0;
    return typeof el.innerText === "string" ? el.innerText.length : (el.textContent || "").length;
  }

  function absolutize(root, base) {
    if (!root || !base) return root;
    for (const node of root.querySelectorAll("a[href],img[src]")) {
      const attr = node.tagName === "A" ? "href" : "src";
      const raw = node.getAttribute(attr);
      if (!raw || SKIP_PROTO.test(raw)) continue;
      try { node.setAttribute(attr, new URL(raw, base).href); } catch (e) { /* 保留原值 */ }
    }
    return root;
  }

  function pickArticle(doc) {
    if (!global.Readability) return null;
    let clone;
    try { clone = doc.cloneNode(true); } catch (e) { return null; }
    if (!clone.body) return null;
    try {
      const art = new global.Readability(clone, {
        charThreshold: 200,
        keepClasses: false,
        serializer: (el) => el,
      }).parse();
      if (art && art.content && art.textContent && art.textContent.length > 200) return art;
    } catch (e) { /* 改用整頁 */ }
    return null;
  }

  function cellText(cell) {
    return String(cell.textContent || "").replace(/\s+/g, " ").trim().replace(/\|/g, "\\|");
  }

  function directRows(table) {
    const list = [];
    for (const child of table.children) {
      const tag = child.tagName;
      if (tag === "TR") {
        list.push(child);
      } else if (tag === "THEAD" || tag === "TBODY" || tag === "TFOOT") {
        for (const tr of child.children) {
          if (tr.tagName === "TR") list.push(tr);
        }
      }
    }
    return list;
  }

  function parseTableRows(table) {
    const rows = [];
    for (const tr of directRows(table)) {
      const cells = [];
      for (const cell of tr.children) {
        if (cell.tagName !== "TD" && cell.tagName !== "TH") continue;
        const rawSpan = Number(cell.getAttribute("colspan"));
        const span = Number.isFinite(rawSpan) && rawSpan >= 1 ? Math.min(8, Math.floor(rawSpan)) : 1;
        const text = cellText(cell);
        for (let i = 0; i < span; i += 1) cells.push(i === 0 ? text : "");
      }
      if (cells.some(Boolean)) rows.push(cells);
    }
    return rows;
  }

  function formatGfmTable(rows) {
    const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
    const pad = (row) => {
      const copy = row.slice();
      while (copy.length < width) copy.push("");
      return copy;
    };
    const head = pad(rows[0]);
    const out = ["| " + head.join(" | ") + " |", "| " + head.map(() => "---").join(" | ") + " |"];
    for (let i = 1; i < rows.length; i += 1) out.push("| " + pad(rows[i]).join(" | ") + " |");
    return "\n\n" + out.join("\n") + "\n\n";
  }

  function preCollapseTables(root, tableMap) {
    const tables = root.querySelectorAll("table");
    for (let i = tables.length - 1; i >= 0; i -= 1) {
      const table = tables[i];
      const rows = parseTableRows(table);
      if (!rows.length) { table.remove(); continue; }
      const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
      if (rows.length >= 2 && width >= 2) {
        const idx = tableMap.length;
        tableMap.push(formatGfmTable(rows));
        table.textContent = "";
        table.setAttribute("data-clipper-t", String(idx));
      }
    }
  }

  function makeTurndown(tableMap) {
    const td = new global.TurndownService({
      headingStyle: "atx",
      hr: "---",
      bulletListMarker: "-",
      codeBlockStyle: "fenced",
      fence: "```",
      emDelimiter: "_",
      strongDelimiter: "**",
      linkStyle: "inlined",
    });
    td.addRule("strikethrough", {
      filter: ["del", "s", "strike"],
      replacement: (content) => (content.trim() ? "~~" + content.trim() + "~~" : ""),
    });
    td.addRule("taskListItems", {
      filter: (node) => node.nodeName === "INPUT" && node.type === "checkbox",
      replacement: (content, node) => (node.checked ? "[x] " : "[ ] "),
    });
    td.remove(["script", "style", "noscript", "iframe", "form", "button", "svg"]);
    td.addRule("emptyLink", {
      filter: (node) => node.nodeName === "A" && !node.textContent.trim() && !node.querySelector("img"),
      replacement: () => "",
    });
    td.addRule("clipperTable", {
      filter: (node) => node.nodeName === "TABLE",
      replacement: (content, node) => {
        const idx = node.getAttribute("data-clipper-t");
        if (idx !== null) return tableMap[Number(idx)] || "";
        if (content && content.trim()) return "\n\n" + content.trim() + "\n\n";
        const rows = parseTableRows(node);
        return rows.length ? "\n\n" + rows.map((row) => row.filter(Boolean).join(" · ")).join("\n") + "\n\n" : "";
      },
    });
    td.addRule("figureCaption", {
      filter: "figcaption",
      replacement: (content) => (content.trim() ? "\n\n*" + content.trim() + "*\n\n" : ""),
    });
    // 很多站的清單是「一列一個 <a class="row">」，a 是行內元素，Turndown 會把整區壓成一行。
    td.addRule("listRow", {
      filter: (node) => {
        if (node.nodeName !== "A" && node.nodeName !== "DIV") return false;
        const cls = typeof node.className === "string" ? node.className : "";
        const parent = node.parentElement;
        return !!parent && parent.children.length > 3 && /(^|[\s_-])(row|lrow|listrow|item)([\s_-]|$)/i.test(cls);
      },
      replacement: (content) => (content.trim() ? "\n" + content.trim() + "\n" : ""),
    });
    return td;
  }

  function normalize(md) {
    return String(md || "")
      .replace(/\u00a0/g, " ")
      .replace(/[\u200b-\u200d\ufeff]/g, "")
      .replace(/[ \t]+$/gm, "")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\s+/, "")
      .trim();
  }

  function toMarkdown(root, td, tableMap) {
    preCollapseTables(root, tableMap);
    return normalize(td.turndown(root));
  }

  function stripBoilerplate(clone) {
    try {
      for (const node of clone.querySelectorAll(BOILERPLATE_SEL)) node.remove();
    } catch (e) {
      for (const sel of BOILERPLATE) {
        try { for (const node of clone.querySelectorAll(sel)) node.remove(); } catch (err) { /* 無效選擇器 */ }
      }
    }
    return clone;
  }

  function densestContainer(doc) {
    let best = doc.body;
    let bestLen = 0;
    for (const sel of ["main", "article", "[role='main']", "#content", ".content", ".post", "body"]) {
      const el = doc.querySelector(sel);
      const len = textLength(el);
      if (len > bestLen) { best = el; bestLen = len; }
    }
    return best;
  }

  function wholePageMarkdown(doc, baseUri, td, tableMap) {
    if (!doc.body) return "";
    const container = densestContainer(doc);
    if (!container) return "";
    const clone = container.cloneNode(true);
    stripBoilerplate(clone);
    absolutize(clone, baseUri);
    return toMarkdown(clone, td, tableMap);
  }

  function convertEscapedTables(text, doc) {
    if (!/<table/i.test(text)) return text;
    return text.replace(/<table[\s\S]*?<\/table>/gi, (block) => {
      let holder;
      try {
        holder = doc.createElement("div");
        holder.innerHTML = block;
      } catch (e) { return ""; }
      const table = holder.querySelector("table");
      if (!table) return "";
      const rows = parseTableRows(table);
      return rows.length ? formatGfmTable(rows) : "";
    });
  }

  function imageMarkdown(mode, alt, src) {
    if (mode === "keep") return "![" + alt + "](" + src + ")";
    if (mode === "url") return " " + src + " ";
    return String(alt || "").trim();
  }

  function normalizeImageMode(value) {
    return value === "keep" || value === "url" ? value : "text";
  }

  function compileBan(list) {
    const out = [];
    for (const raw of toList(list)) {
      const rule = String(raw == null ? "" : raw).trim();
      if (!rule) continue;
      const asRegex = rule.match(/^\/(.+)\/([a-z]+)?$/i);
      if (!asRegex) { out.push(rule.toLowerCase()); continue; }
      try { out.push(new RegExp(asRegex[1], String(asRegex[2] || "").replace(/g/g, ""))); } catch (e) { /* 壞掉的正則略過 */ }
    }
    return out;
  }

  function isBanned(line, ban) {
    if (!ban.length) return false;
    const lower = line.toLowerCase();
    for (const rule of ban) {
      if (typeof rule === "string" ? lower.indexOf(rule) !== -1 : rule.test(line)) return true;
    }
    return false;
  }

  function cleanProseSegment(text, doc, pageUrl, origin, policy, imgMode, ban) {
    let out = convertEscapedTables(text, doc)
      .replace(IMG_LINK_RE, (m, img, rest) => img + rest)
      .replace(BAD_LINK_RE, (m, label) => {
        const t = String(label || "").trim();
        return /^[-_\d\s.·]*$/.test(t) ? "" : t;
      })
      .replace(BAD_IMG_RE, "")
      .replace(IMG_RE, (m, alt, src) => (JUNK_IMAGE.test(src) ? "" : imageMarkdown(imgMode, alt, src)));

    const kept = [];
    for (let line of out.split("\n")) {
      if (isBanned(line, ban)) continue;
      const core = line.replace(/^\s*[-*+]\s+/, "").replace(/^\s*\d+[.)]\s+/, "").trim();
      if (core && core.charAt(0) !== "|") {
        if (JUNK_EXACT.test(core)) continue;
        const rest = core.replace(JUNK_WORDS, "").trim();
        if (!rest || /^[-–—_=·•|.,:：\s]+$/.test(rest) || /^[\d\s\-_·•|]{1,10}$/.test(rest) || /^\[[\d\s]*\]\([^)]*\)$/.test(core)) continue;
      }
      if (policy !== "all" && line.indexOf("](") !== -1) {
        line = line.replace(LINK_RE, (whole, label, href) => {
          if (!/^https?:/i.test(href)) return label || "";
          const self = href === pageUrl;
          const sameSite = !!origin && (href === origin || href.indexOf(origin + "/") === 0);
          if (policy === "same-site" ? (self || sameSite) : self) return whole;
          return (label || "").trim() || href;
        });
      }
      if (line.indexOf("**") !== -1) {
        const count = (line.match(/\*\*/g) || []).length;
        if (count % 2 === 1) {
          const at = line.lastIndexOf("**");
          line = line.slice(0, at) + line.slice(at + 2);
        }
      }
      kept.push(line);
    }
    return kept.join("\n");
  }

  // 同一個區塊（空白行隔開）重複出現只留第一條；表格與程式碼圍籬不動。
  function mergeBlocks(md) {
    const lines = String(md || "").split("\n");
    const out = [];
    const seen = new Set();
    let removed = 0;
    let buf = [];
    let fenceChar = "";
    let fenceLen = 0;

    const flush = () => {
      if (!buf.length) return;
      const text = buf.join("\n");
      buf = [];
      const isTable = text.split("\n").some((line) => line.trim().charAt(0) === "|");
      let key = text.replace(/\s+/g, " ").trim();
      // 「162954真埃斯卡洛斯盔甲材料 1 種」這種列：編號與材料數不同、東西是同一件，
      // 去掉前面的編號與後面的材料／怪物／等級尾巴再比，才合得起來。
      if (key.indexOf("\n") === -1 && /^\d+\S/.test(key)) {
        key = key
          .replace(/^\d+/, "")
          .replace(/\s*(材料|怪物)\s*\d+\s*種.*$/, "")
          .replace(/\s*Lv\s*[\d~\-–]+.*$/i, "")
          .trim();
      }
      if (!isTable && key.length > 1 && seen.has(key)) { removed += 1; return; }
      if (key) seen.add(key);
      out.push(text, "");
    };

    for (const line of lines) {
      const m = line.match(/^\s*(`{3,}|~{3,})/);
      if (fenceChar) {
        out.push(line);
        if (m && m[1][0] === fenceChar && line.trim().length >= fenceLen) fenceChar = "";
        continue;
      }
      if (m) {
        flush();
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        out.push(line);
        continue;
      }
      if (!line.trim()) { flush(); continue; }
      buf.push(line);
    }
    flush();

    return { text: out.join("\n"), removed: removed };
  }

  function cleanMarkdown(md, doc, pageUrl, policy, imgMode, ban, mergeDup) {
    const mode = policy || "none";
    let origin = "";
    try { origin = new URL(pageUrl).origin; } catch (e) { origin = ""; }

    const lines = String(md || "").split("\n");
    const out = [];
    let buf = [];
    let fenceChar = "";
    let fenceLen = 0;

    const flush = () => {
      if (!buf.length) return;
      out.push(cleanProseSegment(buf.join("\n"), doc, pageUrl, origin, mode, imgMode, ban));
      buf = [];
    };

    for (const line of lines) {
      const m = line.match(/^\s*(`{3,}|~{3,})/);
      if (!fenceChar && m) {
        flush();
        fenceChar = m[1][0];
        fenceLen = m[1].length;
        out.push(line);
      } else if (fenceChar) {
        out.push(line);
        if (m && m[1][0] === fenceChar && m[1].length >= fenceLen && line.trim().length === m[1].length) {
          fenceChar = "";
          fenceLen = 0;
        }
      } else {
        buf.push(line);
      }
    }
    flush();

    let text = normalize(out.join("\n"));
    let removed = 0;
    if (mergeDup !== false) {
      const merged = mergeBlocks(text);
      text = normalize(merged.text);
      removed = merged.removed;
    }
    return { text: text, removed: removed };
  }

  const IMG_MAX = 800;
  const IMG_MAX_LEN = 560000; // base64 長度上限，約 400KB 原始檔

  // 檔名吃「道具名稱」優先，網址只是後備：圖示本身看不出是哪件道具。
  function imageName(source, used) {
    const raw = String(source == null ? "" : source).trim();
    let base = "";
    if (/^https?:/i.test(raw)) {
      try {
        const u = new URL(raw, (typeof location !== "undefined" && location.href) || "https://example.com/");
        base = decodeURIComponent((u.pathname.split("/").filter(Boolean).pop() || "").replace(/\.[a-z0-9]+$/i, ""));
      } catch (e) { base = ""; }
    } else {
      base = raw;
    }
    base = base.normalize("NFKC").replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "image";
    let name = base + ".png";
    let n = 2;
    while (used.has(name)) { name = base + "-" + n + ".png"; n += 1; }
    used.add(name);
    return name;
  }

  // 一列一件道具時，圖的下一個兄弟節點就是名字、上一個是編號（例：201282 騎士團單手劍(刻印)）。
  function imageLabel(img) {
    const row = img.closest("a, li, tr, .row");
    const nameEl = img.nextElementSibling;
    const idEl = img.previousElementSibling;
    const id = idEl && /^\d{1,12}$/.test((idEl.textContent || "").trim()) ? idEl.textContent.trim() : "";
    let name = (nameEl && nameEl.textContent ? nameEl.textContent : "").trim();
    if (!name || name.length > 80) name = row && row.textContent ? row.textContent : "";
    name = String(name).replace(/\s+/g, " ").trim();
    if (!name) return "";
    return id && name.indexOf(id) !== 0 ? id + name : name;
  }

  // 只收「瀏覽器已經解碼好」的圖：畫進 canvas 再輸出，完全不對站方發出請求。
  // 沒載入完的（多半是 lazy）直接跳過，寧可少收也不製造流量。
  function encodeImages(urls) {
    const want = new Set(urls || []);
    const out = [];
    for (const img of document.querySelectorAll("img")) {
      const src = img.currentSrc || img.src;
      if (!src || !want.has(src)) continue;
      if (!img.complete || !img.naturalWidth || img.naturalWidth < 8 || img.naturalHeight < 8) continue;
      let data = "";
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0);
        data = canvas.toDataURL("image/png");
      } catch (e) { continue; }
      if (!data.startsWith("data:image/png;base64,") || data.length > IMG_MAX_LEN) continue;
      out.push({ url: src, data: data.slice(22) });
    }
    return out;
  }

  function collectImages() {
    const used = new Set();
    const seen = new Set();
    const seenItems = new Set();
    const out = [];
    for (const img of document.querySelectorAll("img")) {
      if (out.length >= IMG_MAX) break;
      const src = img.currentSrc || img.src;
      if (!src || seen.has(src) || JUNK_IMAGE.test(src)) continue;
      if (img.closest("header, nav, footer, .sidebar, .menu, .breadcrumb")) continue;
      const label = imageLabel(img);
      const item = itemKey(label);
      if (item && seenItems.has(item)) continue;
      if (!img.complete || !img.naturalWidth || img.naturalWidth < 8 || img.naturalHeight < 8) continue;
      seen.add(src);
      if (item) seenItems.add(item);
      let data = "";
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0);
        data = canvas.toDataURL("image/png");
      } catch (e) { continue; } // 跨網域會污染畫布，跳過
      if (!data.startsWith("data:image/png;base64,") || data.length > IMG_MAX_LEN) continue;
      out.push({ name: imageName(label || src, used), data: data.slice(22) });
    }
    return out;
  }

  // 同一件東西在不同列可能有不同編號、不同圖檔，但名字一樣——只留第一張。
  function itemKey(label) {
    return String(label || "").replace(/^\d+/, "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  // 給 debugger 模式用：只回網址與命名，不碰 canvas，載入過的圖交給 CDP 讀原始位元組。
  function imageRefs() {
    const used = new Set();
    const seen = new Set();
    const seenItems = new Set();
    const out = [];
    for (const img of document.querySelectorAll("img")) {
      if (out.length >= IMG_MAX) break;
      const src = img.currentSrc || img.src;
      if (!src || seen.has(src) || JUNK_IMAGE.test(src)) continue;
      if (img.closest("header, nav, footer, .sidebar, .menu, .breadcrumb")) continue;
      const label = imageLabel(img);
      const item = itemKey(label);
      if (item && seenItems.has(item)) continue;
      seen.add(src);
      if (item) seenItems.add(item);
      out.push({ url: src, name: imageName(label || src, used) });
    }
    return out;
  }

  function readMeta(doc) {
    const pick = (sel, attr) => {
      const el = doc.querySelector(sel);
      return el ? String(el.getAttribute(attr) || "").trim() : "";
    };

    let ld = null;
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const parsed = JSON.parse(script.textContent || "{}");
        const nodes = Array.isArray(parsed) ? parsed : (parsed["@graph"] || [parsed]);
        for (const node of nodes) {
          if (!node || typeof node !== "object") continue;
          if (/Article|BlogPosting|NewsArticle|WebPage|CreativeWork|DiscussionForumPosting/i.test(String(node["@type"] || ""))) { ld = node; break; }
          if (!ld) ld = node;
        }
      } catch (e) { /* 忽略壞掉的 JSON-LD */ }
      if (ld) break;
    }

    const authorOf = (value) => {
      if (!value) return "";
      if (typeof value === "string") return value;
      if (Array.isArray(value)) return authorOf(value[0]);
      return String(value.name || "");
    };

    return {
      title: pick('meta[property="og:title"]', "content") || String((ld && ld.headline) || ""),
      site: pick('meta[property="og:site_name"]', "content") || String((ld && ld.publisher && ld.publisher.name) || ""),
      author: authorOf(ld && ld.author) || pick('meta[name="author"]', "content") || pick('meta[property="article:author"]', "content"),
      published: String((ld && (ld.datePublished || ld.dateCreated)) || "") || pick('meta[property="article:published_time"]', "content") || pick("time[datetime]", "datetime"),
      canonical: pick('link[rel="canonical"]', "href"),
      description: pick('meta[property="og:description"]', "content") || pick('meta[name="description"]', "content"),
    };
  }

  function toList(value) {
    return !value ? [] : (Array.isArray(value) ? value : [value]);
  }

  function extract(doc, url, opts) {
    const linkPolicy = (opts && opts.links) || "none";
    const rules = (opts && opts.rules) || null;
    const imagePolicy = normalizeImageMode(opts && opts.images);
    const ban = compileBan(toList(rules && rules.ban).concat(toList(opts && opts.ban)));
    const info = readMeta(doc);
    const baseUri = doc.baseURI || (doc.location && doc.location.href) || url;

    let base = doc;
    if (rules && rules.exclude) {
      base = doc.cloneNode(true);
      for (const sel of toList(rules.exclude)) {
        try { base.querySelectorAll(sel).forEach((node) => node.remove()); } catch (e) { /* 無效選擇器 */ }
      }
    }

    const title = info.title || cleanTitle(doc);
    const bodyChars = textLength(base.body);
    const nodes = doc.getElementsByTagName("*").length;
    const tableMap = [];
    const td = makeTurndown(tableMap);

    let art = null;
    let md = "";
    let mode = "";

    if (rules && rules.include) {
      const parts = [];
      for (const sel of toList(rules.include)) {
        try { base.querySelectorAll(sel).forEach((node) => parts.push(node.outerHTML)); } catch (e) { /* 無效選擇器 */ }
      }
      if (parts.length) {
        const holder = doc.createElement("div");
        holder.innerHTML = parts.join("\n");
        stripBoilerplate(holder);
        absolutize(holder, baseUri);
        md = toMarkdown(holder, td, tableMap);
        mode = "rules";
      }
    }

    if (!md) {
      art = pickArticle(base);
      if (art) {
        absolutize(art.content, baseUri);
        md = toMarkdown(art.content, td, tableMap);
        mode = "readability";
      } else if (base.body) {
        const bodyClone = base.body.cloneNode(true);
        absolutize(bodyClone, baseUri);
        md = toMarkdown(bodyClone, td, tableMap);
        mode = "body";
      } else {
        mode = "body";
      }
    }

    if (mode !== "rules" && (!md || md.length < bodyChars * 0.6)) {
      const whole = wholePageMarkdown(base, baseUri, td, tableMap);
      if (whole.length > md.length * 1.15) {
        md = whole;
        mode = "whole-page";
      }
    }

    if (md.length < 200) {
      const text = doc.body ? doc.body.innerText : "";
      if (text) { md = normalize(text); mode = "text"; }
    }

    const cleaned = cleanMarkdown(md, doc, url, linkPolicy, imagePolicy, ban, (opts && opts.merge) !== false);
    md = cleaned.text;

    const cjk = (md.match(/[\u3400-\u9fff]/g) || []).length;
    const words = md.split(/\s+/).filter(Boolean).length;

    return {
      url: url,
      title: title || url,
      markdown: md,
      meta: {
        byline: info.author || (art && art.byline) || "",
        excerpt: info.description || (art && art.excerpt) || "",
        siteName: info.site || (art && art.siteName) || "",
        publishedTime: info.published || (art && art.publishedTime) || "",
        canonical: info.canonical || "",
        lang: (doc.documentElement && doc.documentElement.getAttribute("lang")) || "",
        chars: md.length,
        words: words,
        cjk: cjk,
        nodes: nodes,
        bodyChars: bodyChars,
        mode: mode,
        links: linkPolicy,
        images: imagePolicy,
        merged: cleaned.removed,
      },
    };
  }

  global.Clipper = { extract: extract, collectImages: collectImages, encodeImages: encodeImages, imageRefs: imageRefs, imageName: imageName, imageLabel: imageLabel };
})(typeof window !== "undefined" ? window : globalThis);
