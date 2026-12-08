"use strict";

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || msg.target !== "offscreen") return;

  if (msg.type === "MAKE_URL") {
    try {
      const blob = new Blob([msg.text], { type: "text/markdown;charset=utf-8" });
      sendResponse({ ok: true, url: URL.createObjectURL(blob) });
    } catch (e) {
      sendResponse({ ok: false, error: (e && e.message) || String(e) });
    }
    return true;
  }

  if (msg.type === "REVOKE") {
    try { URL.revokeObjectURL(msg.url); } catch (e) { /* 已釋放 */ }
    sendResponse({ ok: true });
    return true;
  }

  if (msg.type === "FIND_NOTE") {
    (async () => {
      try {
        const dir = await idbGet("outDir");
        if (!dir) { sendResponse({ ok: false, error: "no-folder" }); return; }
        let target = dir;
        for (const part of String(msg.folder || "").split("/").filter(Boolean)) {
          try { target = await target.getDirectoryHandle(part); } catch (e) { sendResponse({ ok: true, name: "" }); return; }
        }
        const needle = 'url: "' + msg.url + '"';
        let found = "";
        try {
          for await (const entry of target.values()) {
            if (!entry || entry.kind !== "file" || !/\.md$/i.test(entry.name)) continue;
            const file = await entry.getFile();
            const head = await file.slice(0, 900).text();
            if (head.indexOf(needle) !== -1) { found = entry.name; break; }
          }
        } catch (e) { /* 不支援列舉就回空的 */ }
        sendResponse({ ok: true, name: found });
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
    })();
    return true;
  }

  if (msg.type === "EXISTS") {
    (async () => {
      try {
        const dir = await idbGet("outDir");
        if (!dir) { sendResponse({ ok: false, error: "no-folder" }); return; }
        const parts = String(msg.dir || "").split("/").filter(Boolean);
        let target = dir;
        for (const part of parts) target = await target.getDirectoryHandle(part, { create: true });
        const have = [];
        for (const name of msg.names || []) {
          try { await target.getFileHandle(name); have.push(name); } catch (e) { /* 不存在 */ }
        }
        sendResponse({ ok: true, have });
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
    })();
    return true;
  }

  if (msg.type === "READ") {
    (async () => {
      try {
        const dir = await idbGet("outDir");
        if (!dir) { sendResponse({ ok: false, error: "no-folder" }); return; }
        const parts = String(msg.path || "").split("/").filter(Boolean);
        const filename = parts.pop();
        let target = dir;
        for (const part of parts) target = await target.getDirectoryHandle(part, { create: true });
        const handle = await target.getFileHandle(filename);
        const file = await handle.getFile();
        sendResponse({ ok: true, text: await file.text() });
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
    })();
    return true;
  }

  if (msg.type === "WRITE_BIN_BATCH") {
    (async () => {
      try {
        const dir = await idbGet("outDir");
        if (!dir) { sendResponse({ ok: false, error: "no-folder" }); return; }
        const perm = await dir.queryPermission({ mode: "readwrite" });
        if (perm !== "granted") { sendResponse({ ok: false, error: "no-permission" }); return; }

        const bytes = (b64) => {
          const bin = atob(b64);
          const out = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
          return out;
        };

        let written = 0;
        for (const file of msg.files || []) {
          const parts = String(file.path || "").split("/").filter(Boolean);
          const filename = parts.pop();
          if (!filename) continue;
          let target = dir;
          for (const part of parts) target = await target.getDirectoryHandle(part, { create: true });
          const handle = await target.getFileHandle(filename, { create: true });
          const writable = await handle.createWritable();
          await writable.write(bytes(file.data));
          await writable.close();
          written += 1;
        }
        sendResponse({ ok: true, written });
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
    })();
    return true;
  }

  if (msg.type === "WRITE") {
    (async () => {
      try {
        const dir = await idbGet("outDir");
        if (!dir) { sendResponse({ ok: false, error: "no-folder" }); return; }
        const perm = await dir.queryPermission({ mode: "readwrite" });
        if (perm !== "granted") { sendResponse({ ok: false, error: "no-permission" }); return; }

        const parts = String(msg.path || "").split("/").filter(Boolean);
        const filename = parts.pop();
        if (!filename) { sendResponse({ ok: false, error: "bad-path" }); return; }

        let target = dir;
        for (const part of parts) target = await target.getDirectoryHandle(part, { create: true });
        const handle = await target.getFileHandle(filename, { create: true });
        const writable = await handle.createWritable();
        await writable.write(msg.text);
        await writable.close();
        sendResponse({ ok: true, name: filename });
      } catch (e) {
        sendResponse({ ok: false, error: (e && e.message) || String(e) });
      }
    })();
    return true;
  }
});
