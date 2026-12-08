# REVIEW.md — 給其他 AI 的審查說明

## 這是什麼

Chrome MV3 擴充：把當前頁面抽成乾淨 Markdown，寫進使用者指定的資料夾（File System Access），寫不進去才退回下載。零網路、零伺服器、零追蹤。

```
extension/   要審的程式（18 檔，其中 vendor/ 是 readability 與 turndown）
_test/       jsdom 驗證腳本
check.ps1    一鍵檢查
```

## 先跑這個

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1
```

12 項，結尾印 `ALL PASS` 或 `FAILED: n`。它驗：語法、manifest 契約、無網路與動態執行、46 條行為斷言、封裝內容、README 版本同步。

## 不可違反的契約

1. **零網路**：`extension/*.js` 不得出現 `fetch(` 或 `XMLHttpRequest`
2. **權限固定**：只有 `activeTab, scripting, downloads, storage, offscreen, debugger`；不得有 `host_permissions`、`content_scripts`。`debugger` 只給「用除錯器讀圖」那個開關用，attach 後必須在 `finally` detach
3. **只在手勢當下注入**：使用者按快捷鍵或按鈕才 `scripting.executeScript`，不得常駐
4. **輸出格式**：檔案一定以 `---` front matter 開頭，含 `clipper:` 且等於 manifest 版本
5. **寫檔順序**：使用者選的資料夾優先；失敗才跳「另存新檔」，不得靜默丟進下載資料夾
6. **副作用邊界**：只有 `expand.js` 會動頁面 DOM（展開、點擊），過濾一律在 `cleanMarkdown()` 內做

## 需要人／模型判斷，自動化驗不到

- `JUNK_LINE` / `JUNK_WORDS` / `JUNK_IMAGE` 的誤殺風險：整行比對，但短行（如「分享」當標題）會被吃掉
- BAN 規則同樣是整行含字即丟，使用者自己填的字串（例如 `圖`）會連正文一起砍；這是設定頁明講的語意，不算 bug
- `renderTable()` 的近似：`colspan` 以重複或空欄處理，`rowspan` 不處理
- `actions` 會真的點擊使用者指定的元素，可能觸發頁面副作用（送出表單、下單）
- 符號收合鈕（`＋`、`▸`）靠 `aria-expanded`、`aria-label`／`title` 或標題列判斷；只畫圖示、不帶任何屬性的站會漏點
- `listRow` 規則看的是 class（row／lrow／item）加「兄弟超過 3 個」，可能把導覽列也拆成一行一項；內容不會掉，只是多換行
- 「顯示更多」會一路點到沒有新節點為止，遇到上萬筆的分區會載入很久（單次剪藏可能一兩分鐘）；180 秒是保險絲，不是可調值
- 存圖片用 canvas 重新編碼成 PNG，畫質與原檔不同、體積可能變大；只收瀏覽器已解碼的圖，所以要先自動走一遍頁面讓 lazy 圖載入，走不到的就沒有
- 圖跟著筆記放在 `<筆記檔名>/`；0.22 以前存在 `images/` 的舊圖不會自動搬過去，重剪同一頁時會在新資料夾再收一份
- 認筆記靠「索引 → 掃資料夾前 900 bytes 的 front matter」；資料夾放了幾千個 .md 時這一步會慢一點，但只讀開頭，不會整份讀進來
- 覆蓋模式靠 `chrome.storage.local` 的 url → 檔名索引；換資料夾、檔案被外部刪掉、清掉擴充資料時會退回新增，不會猜
- 覆蓋時只比正文長度：新的較短就保留舊檔，這是防止展開失敗把好內容蓋掉的取捨，不是逐段合併
- 自動展開仍可能在站方延遲很久才補內容時漏抓（它只等到「節點不再增加」為止）
- 文字合併以空白行分塊：站方若把兩件不同道具黏在同一塊、或同一塊裡混了會變動的編號，就不會被合併；表格與程式碼圍籬一律不動
- 存圖前的自動捲動會讓瀏覽器去載 lazy 圖（等同使用者自己捲），不是零請求
- 51 萬字的頁面轉換約 1.8 秒，期間阻塞主執行緒
- `expand.js` 點完收合鈕就重掃，靠 `aria-expanded`／`data-open` 判斷已展開、靠 `data-lfold` 這類站方鍵去重；兩者都沒有的站，重繪後可能重複點同一區塊

## 已知限制（不要當 bug 回報）

- 虛擬滾動的列表會漏內容
- 需要登入或手動點擊才出現的內容拿不到
- 只保留圖片網址，不下載圖片
- 下載模式下 Chrome 有時不採用 `filename`（變成 UUID 或「下載.md」）——這是資料夾模式為主路徑的原因
- 抽不到主文時會退化成整頁或純文字，`mode` 欄位會說明走了哪條路

## 審查重點

| 檔案 | 看什麼 |
| --- | --- |
| `extractor.js` | `extract()` 的分支順序 `rules → readability → whole-page → text`；改動最容易讓某些站抽不到 |
| `background.js` | 注入參數 `args: [deep, links, rules, images, ban]` 與 `func` 簽名必須一致；front matter 欄位 |
| `expand.js` | 三段順序不能顛倒：分區展開 → 等內容 → 顯示更多；分區展開只給 45% 預算、等內容到 60%，其餘留給載入。收合鈕只點未展開的，重繪後靠狀態與站方鍵去重 |
| `manifest.json` | 權限若有增加，必須說明理由 |

## 驗證分級

- 自動：`check.ps1`
- 半自動：`_test/` 可單獨跑（`check.mjs`、`tables.mjs`、`clean.mjs`、`rules.mjs`、`actions.mjs`、`waitfor.mjs`、`bench.mjs`）
- 只能實機：Chrome 載入後按快捷鍵的實際行為、資料夾授權、下載命名

## 版本

0.24.0，封裝 `dist/clipper-0.24.0.zip`。
