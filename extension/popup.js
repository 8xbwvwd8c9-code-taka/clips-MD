const outEl = document.getElementById("out");
const btn = document.getElementById("clip");
const deepEl = document.getElementById("deep");
const linksEl = document.getElementById("links");
const imagesEl = document.getElementById("images");
const useDebuggerEl = document.getElementById("useDebugger");
const saveImagesEl = document.getElementById("saveImages");
const overwriteEl = document.getElementById("overwrite");
const mergeEl = document.getElementById("merge");
const folderEl = document.getElementById("folder");

document.getElementById("ver").textContent = "v" + chrome.runtime.getManifest().version;

chrome.runtime.sendMessage({ type: "GET_SETTINGS" }, (res) => {
  if (!res || !res.ok) return;
  deepEl.checked = res.settings.deep !== false;
  linksEl.value = res.settings.links || "none";
  imagesEl.value = res.settings.images || "text";
  saveImagesEl.checked = !!res.settings.saveImages;
  overwriteEl.checked = res.settings.overwrite !== false;
  mergeEl.checked = res.settings.mergeDuplicates !== false;
  useDebuggerEl.checked = !!res.settings.useDebugger;
});

idbGet("outDir").then((dir) => {
  folderEl.textContent = dir ? "資料夾：" + dir.name : "資料夾：未設定（存到瀏覽器下載）";
}).catch(() => { folderEl.textContent = "資料夾：未設定"; });

deepEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { deep: deepEl.checked } });
});

linksEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { links: linksEl.value } });
});

imagesEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { images: imagesEl.value } });
});

useDebuggerEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { useDebugger: useDebuggerEl.checked } });
});

saveImagesEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { saveImages: saveImagesEl.checked } });
});

overwriteEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { overwrite: overwriteEl.checked } });
});

mergeEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: { mergeDuplicates: mergeEl.checked } });
});

btn.onclick = () => {
  btn.disabled = true;
  outEl.textContent = "擷取中…";
  chrome.runtime.sendMessage({ type: "CLIP_ACTIVE" }, (res) => {
    btn.disabled = false;
    if (res && res.ok) {
      const why = res.where === "folder" ? "" : res.reason === "no-folder" ? "（未設定資料夾）" : res.reason === "no-permission" ? "（授權失效，到設定重新授權）" : res.reason ? "（" + res.reason + "）" : "";
      outEl.textContent = (res.where === "folder" ? (res.kept ? "保留原檔（新抓較少）：" : res.overwritten ? "已覆蓋：" : "寫入資料夾：") : "已下載" + why + "：") + res.name + "\n" + res.chars + " 字" + (res.collected ? " · 收集 " + res.collected : "") + (res.saved ? " · 圖 " + res.saved + " 張" : "") + (res.skipped ? " · 略過 " + res.skipped + " 張（已有）" : "");
    } else {
      outEl.textContent = (res && res.error) || "失敗";
    }
  });
};

document.getElementById("setup").onclick = (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
};

document.getElementById("shortcuts").onclick = (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
};
