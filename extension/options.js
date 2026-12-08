const statusEl = document.getElementById("status");
const pickBtn = document.getElementById("pick");
const clearBtn = document.getElementById("clear");
const recheckBtn = document.getElementById("recheck");

async function refresh() {
  const dir = await idbGet("outDir");
  if (!dir) {
    statusEl.textContent = "目前未指定資料夾：剪下來的檔案會存到瀏覽器下載資料夾。";
    return;
  }
  let perm = "prompt";
  try { perm = await dir.queryPermission({ mode: "readwrite" }); } catch (e) { /* 舊版瀏覽器 */ }
  const granted = perm === "granted";
  recheckBtn.hidden = granted;
  statusEl.textContent = granted
    ? "已連結資料夾：" + dir.name
    : "已連結 " + dir.name + "，但授權失效了 — 按「重新授權」再允許一次。";
}

pickBtn.onclick = async () => {
  try {
    const dir = await window.showDirectoryPicker({ id: "clipper-out", mode: "readwrite" });
    await idbSet("outDir", dir);
    await refresh();
  } catch (e) {
    if (e && e.name === "AbortError") return;
    statusEl.textContent = "選擇失敗：" + ((e && e.message) || e);
  }
};

recheckBtn.onclick = async () => {
  const dir = await idbGet("outDir");
  if (!dir) return;
  try {
    await dir.requestPermission({ mode: "readwrite" });
  } catch (e) { /* 使用者拒絕 */ }
  await refresh();
};

clearBtn.onclick = async () => {
  await idbDel("outDir");
  await refresh();
};

const rulesEl = document.getElementById("rules");
const rulesStatus = document.getElementById("rulesStatus");
const banEl = document.getElementById("ban");
const banStatus = document.getElementById("banStatus");

chrome.storage.sync.get({ ban: [] }, (data) => {
  const list = Array.isArray(data.ban) ? data.ban : [];
  banEl.value = list.join("\n");
});

document.getElementById("saveBan").onclick = () => {
  const list = banEl.value.split("\n").map((line) => line.trim()).filter(Boolean);
  chrome.storage.sync.set({ ban: list }, () => {
    banStatus.textContent = list.length ? "已儲存 " + list.length + " 條 BAN 規則" : "已清空 BAN 規則";
  });
};

chrome.storage.sync.get({ rules: {} }, (data) => {
  rulesEl.value = Object.keys(data.rules || {}).length ? JSON.stringify(data.rules, null, 2) : "";
});

document.getElementById("saveRules").onclick = () => {
  const raw = rulesEl.value.trim();
  let parsed = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      rulesStatus.textContent = "JSON 格式錯誤：" + e.message + " — 這一欄只收整份 JSON；只想 BAN 字串請填上面的 BAN 規則。";
      return;
    }
  }
  chrome.storage.sync.set({ rules: parsed }, () => {
    rulesStatus.textContent = "已儲存 " + Object.keys(parsed).length + " 條規則";
  });
};

refresh();
