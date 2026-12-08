(function (global) {
  "use strict";

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function makeOverlay() {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;z-index:2147483647;left:50%;top:16px;transform:translateX(-50%);width:0;height:0";
    document.documentElement.appendChild(host);
    const root = host.attachShadow({ mode: "open" });
    const box = document.createElement("div");
    box.style.cssText = "font:13px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI','Noto Sans TC',sans-serif;background:#1c1917;color:#fafaf9;padding:7px 14px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.28);white-space:nowrap";
    root.appendChild(box);
    return {
      set(text) { box.textContent = text; },
      close() { host.remove(); },
    };
  }

  function nodeCount() {
    return document.getElementsByTagName("*").length;
  }

  const MORE_TEXT = /(更多|展開|顯示更多|查看更多|閱讀更多|read more|show more|load more|see more|view more|more replies|more comments)/i;
  const FOLD_LABEL = /(展開|收合|折疊|expand|collapse|toggle|show all|see all)/i;
  const FOLD_SYMBOL = /^[+＋▴▸▹▾▿▼▶►›»…⋯]{1,2}$/;
  const NOT_A_FOLD = /(數量|加購|加入|購買|結帳|付款|下單|刪除|移除|送出|提交)/;

  // 站方的收合鈕常只有一個「＋」或「▸」，文字比對抓不到；
  // 這類符號鈕要同時看 aria-expanded、標題或所在標題列，才不會誤點數量加減。
  function isFoldToggle(el) {
    if (el.disabled || el.closest("form")) return false;
    const text = (el.textContent || "").trim();
    const label = ((el.getAttribute("aria-label") || "") + " " + (el.getAttribute("title") || "")).trim();
    if (NOT_A_FOLD.test(text) || NOT_A_FOLD.test(label)) return false;
    if (text && text.length <= 30 && MORE_TEXT.test(text)) return true;
    if (label && FOLD_LABEL.test(label)) return true;
    if (!FOLD_SYMBOL.test(text)) return false;
    return el.hasAttribute("aria-expanded") || !!el.closest("h1,h2,h3,h4") || !!label;
  }

  // 已經展開的收合鈕再點一次會收起來；站方重繪會換掉節點，WeakSet 擋不住，所以看狀態。
  function looksOpen(el) {
    if (el.getAttribute("aria-expanded") === "true") return true;
    const host = el.closest("[data-open]");
    return !!host && host.getAttribute("data-open") === "true";
  }

  // 重繪後節點是新的，靠站方自己的鍵（data-lfold 等）認同一顆鈕；沒有穩定鍵就只靠元素本身。
  function foldKey(el) {
    const host = el.closest("[data-lfold],[data-gfold]");
    const named = (host && (host.getAttribute("data-lfold") || host.getAttribute("data-gfold"))) || el.id;
    return named ? String(named).trim().slice(0, 120) : "";
  }

  async function openAllFolds(deadline) {
    const clicked = new WeakSet();
    const doneKeys = new Set();
    let opened = 0;

    for (const el of Array.prototype.slice.call(document.querySelectorAll("details:not([open])"))) {
      try { el.open = true; opened += 1; } catch (e) { /* 略過 */ }
      if (opened >= 600) return opened;
    }

    let idle = 0;
    while (idle < 2 && opened < 600 && Date.now() < deadline) {
      const buttons = Array.prototype.slice.call(
        document.querySelectorAll("summary, button, [role='button'], [aria-expanded='false']"),
      );
      const picked = [];
      for (let index = 0; index < buttons.length && picked.length < 200; index += 1) {
        const el = buttons[index];
        if (clicked.has(el)) continue;
        if (el.closest("details[open] > summary")) continue;
        if (!isFoldToggle(el) || looksOpen(el)) continue;
        const key = foldKey(el);
        if (key && doneKeys.has(key)) continue;
        picked.push([el, key]);
      }
      if (!picked.length) break;

      let acted = 0;
      for (const [el, key] of picked) {
        if (!el.isConnected) break; // 站方重繪過了，剩下的下一輪重掃
        clicked.add(el);
        if (key) doneKeys.add(key);
        try { el.click(); opened += 1; acted += 1; } catch (e) { /* 略過 */ }
        if (opened >= 600) break;
      }
      idle = acted ? 0 : idle + 1;
      await sleep(220);
    }

    return opened;
  }

  async function scrollPass(deadline, minMs, ui, label) {
    let y = 0;
    let steps = 0;
    let stable = 0;
    let lastHeight = -1;
    const started = Date.now();
    const firstHeight = document.documentElement.scrollHeight;
    const min = minMs || (firstHeight < window.innerHeight * 2 ? 4000 : 1500);

    while (Date.now() < deadline) {
      const height = document.documentElement.scrollHeight;
      if (height === lastHeight) stable += 1; else stable = 0;
      lastHeight = height;
      const atBottom = y + window.innerHeight >= height - 4;
      if (atBottom && stable >= 4 && Date.now() - started >= min) break;
      if (!atBottom) {
        y = Math.min(y + window.innerHeight * 0.85, Math.max(0, height - window.innerHeight));
        window.scrollTo({ top: y, left: 0, behavior: "instant" });
        steps += 1;
      }
      ui.set(label + " " + ((Date.now() - started) / 1000).toFixed(1) + "s");
      await sleep(180);
    }

    return steps;
  }

  function emptyFolds() {
    let empty = 0;
    for (const d of document.querySelectorAll("details[open]")) {
      let filled = false;
      for (const child of d.children) {
        if (child.tagName !== "SUMMARY") { filled = true; break; }
      }
      if (!filled) empty += 1;
    }
    return empty;
  }

  async function waitForGrowth(deadline, ui, opened) {
    let last = nodeCount();
    let stable = 0;
    let grew = 0;
    const started = Date.now();
    const need = opened > 4 ? 6 : 4;

    while (Date.now() < deadline) {
      await sleep(300);
      const now = nodeCount();
      if (now > last) { grew += now - last; stable = 0; } else stable += 1;
      last = now;
      const empty = emptyFolds();
      ui.set("展開內容中… +" + grew + " 節點" + (empty ? "，" + empty + " 個還沒填" : ""));
      if (stable >= need && empty === 0 && Date.now() - started > 800) break;
    }

    return grew;
  }

  async function waitForElement(selector, deadline, ui) {
    if (!selector) return false;
    if (document.querySelector(selector)) return true;
    while (Date.now() < deadline) {
      ui.set("等待 " + selector + " …");
      await sleep(250);
      if (document.querySelector(selector)) return true;
    }
    return false;
  }

  async function runActions(actions, deadline, ui) {
    const list = Array.isArray(actions) ? actions.slice(0, 10) : [];
    for (const action of list) {
      if (Date.now() >= deadline) break;
      if (!action || typeof action !== "object") continue;

      if (action.wait) {
        await sleep(Math.max(0, Math.min(5000, Number(action.wait) || 0)));
        continue;
      }

      if (action.waitFor) {
        await waitForElement(String(action.waitFor), Math.min(deadline, Date.now() + 5000), ui);
        continue;
      }

      if (action.scroll) {
        window.scrollTo({ top: document.documentElement.scrollHeight, left: 0, behavior: "instant" });
        await sleep(300);
        continue;
      }

      if (action.click) {
        let nodes = [];
        try { nodes = Array.prototype.slice.call(document.querySelectorAll(String(action.click))); } catch (e) { nodes = []; }
        const limit = action.all ? Math.min(20, nodes.length) : Math.min(1, nodes.length);
        for (let i = 0; i < limit; i += 1) {
          try { nodes[i].click(); } catch (e) { /* 忽略單一元素 */ }
          if (limit > 1) await sleep(120);
        }
        await sleep(200);
      }
    }
  }

  async function run(opts) {
    const maxMs = (opts && opts.maxMs) || 20000;
    const ui = makeOverlay();
    const startY = window.scrollY;
    const deadline = Date.now() + maxMs;
    const t0 = Date.now();
    let steps = 0;
    let opened = 0;
    let grew = 0;

    let waited = false;

    try {
      const waitDeadline = Math.min(deadline, t0 + Math.round(maxMs * 0.6));
      waited = await waitForElement(opts && opts.waitFor, Math.min(deadline, t0 + Math.round(maxMs * 0.3)), ui);
      const startNodes = nodeCount();
      if (opts && opts.actions) {
        ui.set("執行前置動作…");
        await runActions(opts.actions, waitDeadline, ui);
      }
      const grewByActions = nodeCount() - startNodes;
      opened = await openAllFolds(deadline);
      if (opened) {
        ui.set("展開 " + opened + " 個區塊，等內容…");
        grew = await waitForGrowth(deadline, ui, opened);
      }
      if (!grewByActions && (!opened || grew < 5000)) {
        steps += await scrollPass(deadline, 0, ui, "收集整頁中…");
      }
    } finally {
      window.scrollTo({ top: startY, left: 0, behavior: "instant" });
      ui.close();
    }

    return { ms: Date.now() - t0, steps: steps, opened: opened, grew: grew, waited: waited, height: document.documentElement.scrollHeight };
  }

  global.ClipperExpand = { run: run };
})(typeof window !== "undefined" ? window : globalThis);
