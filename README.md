# Clipper — 網頁轉 Markdown

按一下，把正在看的網頁存成 Markdown，直接寫進你的筆記資料夾（Obsidian 之類）。
沒有帳號、沒有伺服器、沒有追蹤，內容不離開這台電腦。

## 有什麼

| 功能 | 說明 |
| --- | --- |
| 一鍵存整頁 | 快捷鍵或彈窗按鈕，Readability 抽正文，抽不到就退整頁 |
| 自動展開 | 收合區塊、`<details>`、標題只有 `＋` 的按鈕都會點開，「顯示更多」也一路載到沒有新東西為止 |
| 文字乾淨 | 論壇樣板行、頭像、追蹤像素、假連結自動去掉；表格補表頭、對齊欄數 |
| 連結與圖片 | 連結可只留文字／保留同站／全留；圖片可只留 alt、留網址、或原樣輸出 |
| 逐站規則 | JSON 指定某站的主文容器、要丟的區塊、展開前要等什麼、要先點什麼 |
| BAN 規則 | 一行一條，整行含這段字就丟（支援 `/正則/`） |
| 存圖片 | 勾了就把頁面上的圖存進**這份筆記自己的資料夾**，檔名用道具／項目名稱；可選用除錯器從快取讀原檔 |
| 文字合併 | 同一段文字重複出現只留第一條（論壇、清單頁很常見），表格與程式碼不動 |
| 同頁覆蓋 | 同一個網址再剪會覆蓋原檔、圖片已有的跳過；新抓的比舊的少就保留舊檔 |

## 由 AI 製作，可自行修改

這個擴充是與 AI 協作寫出來的，原始碼全部在這裡，沒有任何壓縮或混淆：想改就改，改壞了 `git checkout` 回到上一版。授權見 `LICENSE`。

## 安裝

1. `chrome://extensions` → 開開發人員模式 → 「載入未封裝項目」→ 選 `extension\`
2. 點工具列圖示 → 「設定」→ 選一個資料夾（例如 Obsidian vault 裡的 `Clipper`），Chrome 問授權時選「編輯檔案」
3. 在任何頁面按 `Ctrl+Shift+M`（macOS `Command+Shift+M`）

之後檔案直接寫進那個資料夾，檔名 `2026-12-08-014446-標題.md`。

沒選資料夾、或資料夾授權失效時，會跳瀏覽器「另存新檔」對話框（檔名已填好），不會靜默丟進下載資料夾。授權失效的處理：設定頁按「重新授權」。

## 為什麼要選資料夾

擴充不能任意寫檔。寫法有兩種：

| 方式 | 檔名 | 大檔 | 位置 |
| --- | --- | --- | --- |
| File System Access（設定頁選資料夾） | 完全自己決定 | 無限制 | 任意資料夾 |
| `chrome.downloads`（未設定時） | 交給 Chrome，可能被改成 blob 的 UUID | 受 data URL 大小限制 | 下載資料夾 |

所以資料夾模式是主路徑，下載只是沒設定時的退路。

## 深度收集

按下存檔後先展開頁面再抽：

1. **先開分區**：所有 `<details>`（例如 lmwiki 的 182 個抽卡池）與收合鈕——包含只有一個 `＋`／`▸` 的鈕，看 `aria-expanded`、`aria-label`／`title`、或是否長在標題列；數量加減與購買鈕會被排除。站方常在 click 後整段重繪，所以每點一次就重掃：已經 `aria-expanded`／`data-open` 為 true 的不再點，有 `data-lfold` 這類站方鍵的按鍵去重
2. 等分區真的補上內容（不是只看節點數有沒有變）
3. **再載入「顯示更多（再 N 筆）」**：分區開完才輪到它們，每點一次等站方補 250ms，直到沒有這種鈕、或點了也長不出新節點為止。次序很重要——先點「顯示更多」的話，一個一萬多筆的分區會把時間吃光，下面的分區永遠輪不到
4. 完全沒展開到東西時才滾：每步 0.85 個視窗高、180ms，高度連續 4 次沒變就停，短頁至少等 4 秒
5. 回到原本位置，交給 Readability 抽正文

不用設秒數：能開就開、能載就載，停下來是因為「這一輪什麼都沒長」——分區開完、內容補齊、「顯示更多」點到沒有新節點為止，最多再繞四輪。180 秒只是防站方無限生成的保險絲，不是旋鈕。

結果記在 front matter：`collected: "4.2s/6步/15展開/23載入"`（最後一段是「顯示更多」點了幾次）。彈窗可關掉整段。

## 過濾

轉完 Markdown 後再跑一次 `cleanMarkdown()`，處理論壇與列表頁常見的雜訊：

| 規則 | 例子 |
| --- | --- |
| `javascript:`、`#`、空連結不寫入，只留文字 | `[上一篇](javascript:...)` → 整行消失 |
| 純數字／符號的假連結一併清掉 | `[10](javascript:;)`、`[-](javascript:;)` |
| 「連結包圖片」收斂成單一圖片 | `[![](a.png)](a.png)` → `![](a.png)` |
| 連結包圖片、圖後面還跟著說明文字 | `[![](a.png)說明](a.png "回首頁")` → `![](a.png)說明` |
| `data:` 內嵌圖、頭像、表情、追蹤像素不寫入 | `/avataruserpic/`、`pixel.gif`、`doubleclick` |
| 樣板行整行丟棄 | 板務人員、水桶名單、作品介紹、分享、檢舉、上一篇、下一篇、IP 位置、發文時間 |
| 貼文裡被轉義的 `<table>` 還原成 Markdown 表格 | `&lt;table&gt;…` → GFM 表格 |
| 沒有 `<thead>` 的表格自動把首列當表頭 | `<table><tr><td>職業` → `\| 職業 \| … \|` 加分隔列 |
| 連結依設定處理（預設只留文字） | `[力卡溫](https://lmwiki.net/card/261)` → `力卡溫` |
| 圖片依設定處理（預設只留文字） | `![](https://lmwiki.net/icons/iron_boots.png)鋼鐵長靴` → `鋼鐵長靴` |
| BAN 規則命中的行整行丟棄 | `![]`、`/^廣告/` |
| 一列一個 `<a class="row">` 的清單不壓成一行 | `0地名Lv 1`、`1地名Lv 2` → 一列一行 |
| 重複的區塊只留一條（彈窗「文字合併」） | 五次「☆／[聖物卡] 高爾夫球／材料 1 種」→ 一條 |

樣板詞清單在 `extractor.js` 的 `JUNK_EXACT` / `JUNK_WORDS` / `JUNK_IMAGE`，只做整行比對，不動句子中間的字。

### 逐站規則

設定頁可以寫 JSON 指定某站的主文容器或要丟掉的區塊，套用順序在 Readability 之前（`mode: "rules"`）：

```json
{
  "forum.gamer.com.tw": {
    "include": ".c-article",
    "exclude": [".c-post__footer", ".c-article__ad"],
    "waitFor": ".c-article",
    "actions": [{ "click": ".show-all", "all": true }, { "wait": 500 }]
  },
  "example.com": { "include": ".post-body" }
}
```

`actions` 是展開前的動作序列，最多 10 步：`{ "click": "選擇器", "all": true }`（`all` 點前 20 個）、`{ "wait": 毫秒 }`、`{ "waitFor": "選擇器" }`、`{ "scroll": true }`。

host 用完全比對或後綴比對（`gamer.com.tw` 會命中 `forum.gamer.com.tw`）。`include` 命中時只轉那些節點；`exclude` 一律先刪；`waitFor` 會在展開前先等這個選擇器出現（最多吃掉一半的時間預算）。

### metadata

`byline` / `published` / `site` 會先讀 JSON-LD（`Article`、`DiscussionForumPosting` 等）與 `og:*`，抓不到才退回 Readability。有 `<link rel="canonical">` 且同網域時，front matter 的 `url` 用 canonical。

### 連結政策

彈窗的「連結」三選一，預設**只留文字**：

| 選項 | 行為 |
| --- | --- |
| 只留文字（預設） | 除了指向本頁自己的連結，全部拆成純文字；圖片另外由「圖片」選單處理 |
| 保留同站 | 同網域的連結保留成 `[文字](網址)`，站外拆掉 |
| 全部保留 | 原樣輸出 |

### 圖片政策

彈窗的「圖片」三選一，預設**只留文字**：

| 選項 | 行為 |
| --- | --- |
| 只留文字（預設） | 圖片換成 alt 文字，alt 是空的就整段消失：`![](iron_boots.png)鋼鐵長靴` → `鋼鐵長靴` |
| 只留網址 | 圖片換成裸網址，留著日後回查原圖 |
| 保留圖片 | 原樣輸出 `![](網址)`（外層若包著連結，外層先被收斂掉） |

front matter 的 `images` 記錄這次用了哪一種，事後看得出 note 是怎麼來的。

### 存圖片

彈窗勾「同時存圖片」時，存檔會順便把頁面上的圖寫進**同一份筆記的專屬資料夾**——筆記叫 `2026-12-08-130101-製作.md`，圖就在旁邊的 `2026-12-08-130101-製作/` 裡，一份筆記一包，好歸類。front matter 記 `images_saved: N`。

只收**瀏覽器已經解碼好**的圖：把 `<img>` 畫進 canvas 再輸出 PNG，不另外發請求。lazy 圖要有像素，就得先被載入，所以存圖前會自動把頁面走一遍（等同使用者捲動，請求是瀏覽器自己發的），再等 350ms 收圖；沒走到的圖就是沒有，寧缺不抓。上限 800 張、單張 400KB，跨網域會污染畫布、以及 header／nav／footer／sidebar 裡的裝飾圖都跳過。

檔名優先用**道具名稱**：圖所在那一列若長成「編號 + 圖 + 名稱」（例：`201282`、`騎士團單手劍(刻印)`），就存成 `201282騎士團單手劍(刻印).png`；判斷不出來才退回網址末段。重複加 `-2`、`-3`。

同一件道具在不同列可能有不同編號、不同圖檔，**依名稱去重只收第一張**——不會為了九個編號存九張一樣的圖。

同一個資料夾重剪時，**已經存在的圖直接跳過**（先問資料夾有哪些檔名，缺的才讀／才畫），彈窗會顯示「圖 N 張 · 略過 M 張」，front matter 記 `images_saved` 與 `images_skipped`。

勾「用除錯器讀快取」則改走 CDP：`Page.getResourceTree` 找出這個分頁載入過的圖，`Page.getResourceContent` 直接拿原始位元組（webp 存 webp，不重編碼、不受跨網域限制）。一樣只拿已載入的；代價是 attach 期間 Chrome 會顯示「Clipper 已開始偵錯此瀏覽器」的橫幅，存完立刻 detach。沒載入過的圖，兩條路都拿不到。

### 文字合併

彈窗的「文字合併」（預設開）會把**空白行隔開的區塊**去重：同一段文字出現第二次以後只留第一條，front matter 記 `merged: N`。

像 `162954真埃斯卡洛斯盔甲材料 1 種` 這種「編號 + 名稱 + 材料 N 種」的列，比對時會去掉開頭編號與尾端材料／怪物／等級，所以同一件東西不同編號也只留第一條；不同名字（盔甲／頭盔）照樣各留一條。

表格（任何一行以 `|` 開頭）與 ``` 圍籬裡的內容一律不動，避免表格分隔列、程式碼被吃掉。

### 覆蓋舊檔

彈窗勾「同一頁覆蓋舊檔」（預設開）時，第二次剪同一個網址不會再新增一個帶時間戳的檔案，而是**覆蓋原本那一份**——檔名、路徑都不變，只更新內容與 front matter。

做法是記一份 url → 檔名的索引在 `chrome.storage.local`（`clipIndex`）。索引對不上時（換過資料夾、檔案被刪、換瀏覽器）就照舊新增，不會去猜。

覆蓋前會先讀舊檔比長度：**新抓的正文比舊的短就保留舊檔**（只跳過這次寫入，圖片照樣補），避免某次展開失敗把抓好的內容蓋成半份。

### BAN 規則

設定頁「BAN 規則」一行一條，只做整行判斷：**該行含有這段字就整行丟掉**（不分大小寫）。要更精確就寫 `/正則/`：

```
![]
/^廣告/
```

`![]` 命中 alt 為空的圖片，也就是論壇與維基最常見的那種裝飾圖。要有 alt 的圖也一起清掉，用彈窗的「圖片：只留文字」比較直接；BAN 是留給站方固定樣板與臨時想砍的字。

逐站規則 JSON 也能寫 `"ban": ["字串"]`，只對那一站生效，會跟全域清單合併。

## 改快捷鍵

`chrome://extensions/shortcuts`（彈窗右下角直接跳過去）。Chrome 不允許擴充用程式改快捷鍵。

## 權限

| 權限 | 用途 |
| --- | --- |
| `activeTab` | 只在你按快捷鍵或按鈕那一刻取得當前分頁 |
| `scripting` | 把擷取程式注入那一頁 |
| `downloads` | 未設定資料夾時的退路 |
| `storage` | 記住設定 |
| `offscreen` | 產生下載用的 Blob URL、寫入你選的資料夾 |
| `debugger` | 只在勾「用除錯器讀快取」時，存檔那一刻 attach 這個分頁，用 CDP 讀已載入圖片的原始位元組，`finally` 一定 detach；不勾就完全不會用到 |

沒有常駐 content script、沒有 `<all_urls>`、不讀其他分頁、不對外連線。

## 目錄

```
clipper/
├─ extension/
│  ├─ manifest.json
│  ├─ options.html/js        選擇輸出資料夾（File System Access）
│  ├─ idb.js                 handle 存在 IndexedDB
│  ├─ expand.js              自動滾到底、展開「更多」
│  ├─ extractor.js           Readability → Turndown（純函式）
│  ├─ background.js          注入 → 收集 → 寫檔（資料夾優先，下載備援）
│  ├─ offscreen.html/js      Blob URL 與資料夾寫入
│  ├─ popup.html/js          存檔按鈕、資料夾狀態、深度收集開關
│  ├─ icons/
│  └─ vendor/                readability 0.6.0、turndown 7.2.5
├─ dist/clipper-0.23.0.zip   商店上傳用封裝
├─ _test/                    jsdom 離線驗證
└─ LICENSE
```

## 抽取策略

先用 Readability 抽主文；抽到的字數不到整頁內文的 60% 就改用整頁轉換（先砍掉 nav／header／footer／側欄／留言／分享區），避免大表格頁只拿到一半。走了哪條路寫在 front matter 的 `mode`：`readability`、`whole-page`、`body`、`text`。

做法參考 firecrawl（只取設計，沒有貼它的程式碼；它是 AGPL，本專案是 MIT）：先清樣板再判斷主文、相對連結與圖片補成絕對網址、抽完做比例檢查才決定要不要退回整頁。

## 輸出格式

```markdown
---
title: "抽卡｜天堂M維基百科"
url: "https://lmwiki.net/guide/cgacha"
clipped: "2026-12-08T01:44:46+08:00"
site: "天堂M維基百科"
byline: ""
published: ""
lang: "zh-Hant"
chars: 491891
clipper: "0.23.0"
mode: "whole-page"
images: "text"
stats: "nodes=184203 body=452118"
collected: "3.1s/22步/182展開"
---
```

## 限制

- 虛擬滾動的列表（長推文串、訊息流）會把上方節點從 DOM 移除，滾完再抽會漏
- 需要登入或手動點擊才出現的內容拿不到
- Readability 對論壇串、商品頁、儀表板效果一般
- 不下載圖片：預設把圖換成 alt 文字，要留網址或原圖 markdown 就在彈窗切換
- `chrome://`、擴充商店等受保護頁無法注入

## 測試

第一次先裝相依套件（jsdom 等，只給 _test 用，擴充本身零依賴）：

```powershell
cd _test
npm install
```

之後：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File check.ps1   # 全部檢查
cd _test
node check.mjs                                                   # 只跑行為斷言
node run.mjs "https://example.com/article"                        # 單頁抽取
```
