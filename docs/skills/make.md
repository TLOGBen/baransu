# 創作家族：draw · ui · write

<img src="../images/family-make.png" width="320" alt="創作家族概念圖">

> 每個選擇都有理由：先出計畫，再動手，做完自己看過、評過再交。

`/draw` 畫說明用的圖與動畫、`/ui` 改你 app 自己的介面、`/write` 處理文字。

[← 回文件索引](../README.md)

---

## `/draw`

Claude Code：`/baransu:draw`　Codex：`$baransu:draw`

**用途**　把一件東西畫成自包含的視覺：編輯級靜態圖（45 型）、可點可探索的互動圖、程式渲染的影片、或互動元件（機構圖、可拖或會動的圖）；要整頁說明時，保留所選形式，圖件通過各自檢查後同一輪交給 `/ui` 組頁；map 先 finalize，再原檔嵌入。先出計畫、再做、再自己看圖打分修到 8 分。

**什麼時候用**
- 想把點子、系統、流程、資料或故事視覺化、畫成圖、做成動畫、分鏡、reel、發表影片、架構圖、流程圖、時序圖、時間軸、圖表或說明頁。
- 像這樣說就好：「把下單到核准的流程畫成一張圖，我要放進簡報」「做一段小動畫，讓業務看懂重試三次是怎麼回事」「docs 裡那張 draw.io 的架構圖很亂，幫我重畫一張」。貼上 Mermaid 或 Excalidraw 要重畫也行。
- 參數：`<要畫什麼 | 檔案 | repo 目錄 | 貼上的文字> [--lane diagram|map|film|component] [--format 9:16|1:1|16:9] [--dark] [--out <dir>] [--full]`（`--out` 指定輸出資料夾。預設快速：直接畫一版，不建種子、不盲評、不跑細修迴圈；`--full` 或說「精修」「細修」「挑最好的」「跑三個種子」才跑三個種子、盲評挑一個、再細修；「完整」多半是在描述內容，不算）

**四種形式**

| 形式 | 產出 | 機械檢查 |
|---|---|---|
| diagram | 編輯級靜態圖，45 型，HTML ＋ inline SVG；可加 seek overlay 讓圖隨時間動 | `self_check.py` |
| map | 可探索互動圖：architecture／workflow／sequence／data flow／lifecycle／erd／class／tree／timeline／waterfall 十型 | `archify finalize` 收據 |
| film | 程式渲染影片：`seek(t)` → MP4，運鏡、彈簧、節拍網格、合成音效；一條 timeline 可輸出 9:16／1:1／16:9 | `render.mjs` 渲染 ＋ 每個格式的 contact sheet |
| component | 互動元件：機構圖、可拖或會動的圖，一件一個 `<name>.html` | `verify-page.mjs`、`perf-check.mjs` |

**組頁交接**　四種形式都能交給 `/ui`：圖件先通過自己的檢查，再交接原檔、雜湊與所需控制；map 仍須先 finalize。不管是誰叫起的，頁面都在同一輪交給 `/ui`。

**共同骨幹**　一行開工狀態行講清計畫（形式、畫法、型別、尺寸、交付）→ 建（一小時內先給一版能在瀏覽器打開的）→ 自己看（contact sheet／截圖／收據）→ 計分卡每列 ≥ 8，停滯的列記入「未做到的」（影片與元件至少三輪）→ 交付。

**缺素材時**　你提到、但沒給的 logo、截圖或數字，先在 repo 和你指名的頁面找；找不到就留一個寫明該放什麼的空位，不編造，其餘照做，報告寫出要補在哪個檔、哪一行。

**產出**　`.claude/draw/<slug>/`：`<slug>.html`（diagram）、`<slug>.map.html`（map）、`<slug>.film.html` 與 `out/<slug>.mp4`（film）、`<name>.html`（component）；`/ui` 組的頁另名 `<page-name>.html`。每件附 `docs/brief.md`、`docs/scorecard.md`、`docs/review_log.md` 與擷圖。完成報告列出檔案、形式、跑過的檢查與分數。

**自包含**　不連網找內容、不依賴其他 skill 安裝；但使用者指定的品牌來源（網址、token、資料夾、`/ui` 的 `reference-<slug>.md`）可以讀一次存成 profile。

**不適用**
- 改你 app 的 UI → `/ui`（要嵌進站內的圖，先 `export_svg.py` 再交 `/ui`）
- 版面、內文與多圖頁面 → `/ui`（draw 自動交棒；想單獨調整時直接叫 `/ui`）
- 抓網頁成 Markdown → `/read`
- 整理成筆記 → `/learn`
- 接即時資料的數字儀表板

**第三方來源**　diagram、map、手繪動畫等子模組 vendored 自 MIT 授權專案，清單見 `plugins/baransu/skills/draw/NOTICE.md`。

**非互動驅動**　`loop=assisted`。

---

## `/ui`

Claude Code：`/baransu:ui`　Codex：`$baransu:ui`

**用途**　你 repo 裡的 UI 設計主導：定調色／字／版／動效後直接寫改 UI 檔；能從參考網站、截圖、藝術流派抽出設計語言，也能拿既有 UI 對照參考修整；說明頁（講解 X、教學、多圖合讀）也歸這裡——把 `/draw` 做好並通過各自檢查的圖件組成一頁。

**什麼時候用**
- 想讓頁面或元件更好看、不那麼制式、更有設計感，或照某個東西的風格做。
- 像這樣說就好：「訂單頁看起來很陽春，幫我弄得專業一點」「訂單列表想做成 linear.app 那種感覺」。
- 參數：`<brief | 既有 UI 的路徑 | 要學的網址或圖片>`

**運作方式**　改任何檔案前，先在對話中提出設計計畫（色彩、字體角色、版面概念、原則）→ 對照 brief 檢查 → 建 → 自我批評。給了參考時，先把設計語言整理到 `.claude/design/reference-<slug>.md` 再套用；網站打不開、也沒有截圖時，照你的描述做，並寫明沒讀到參考。

**產出**　使用者專案裡的 UI 原始碼；選用的 `.claude/design/reference-<slug>.md`；收尾訊息逐檔列出改了什麼（環境能截圖時附截圖）。

**不適用**
- Claude Design 畫布 mockup → 內建 `design` skill
- 單件圖、影片、機構、互動元件 → `/draw`
- 小寫 `design.md` 技術架構文件不歸這裡管

**非互動驅動**　`loop=not-drivable`。

---

## `/write`

Claude Code：`/baransu:write`　Codex：`$baransu:write`

**用途**　雙語寫作／潤色：套排版與風格規則，輸出 Before/After 與每處改動理由。

**什麼時候用**
- 中英文寫作協助：潤稿、生成、校對。
- 像這樣說就好：「公告草稿讀起來卡卡的，幫我順一下」「操作手冊幫我抓錯字」「幫我寫一封信跟客戶說週六凌晨系統要停四個小時」。
- 參數：`[zh|en] [voice="…"] <文字=潤稿 | prompt=生成 | 檔案路徑=校對>`

**三種模式**（自動分類；語言跟前綴，沒給就自動偵測。潤稿和校對時，前綴跟內文對不上，就照內文的語言處理，第一行先說）

| 模式 | 產出 |
|---|---|
| Refine 潤稿 | Before／After ＋逐條規則標記的修正說明；大約 300 行以上的長文不整篇重貼：直接套用底線規則的修改，其餘編號列出，回覆編號或「全部」再套 |
| Generate 生成 | 新文章＋格式／語氣說明 |
| Proofread 校對 | 自帶樣式的 `錯字修改.html`，六欄錯誤表；錯誤類型固定三種：錯別字／用語不妥／語句不通順 |

**底線規則**　中文禁對仗句、禁排比、禁名詞化；英文另禁 em dash。

**技術文字**　README、文件頁、RFC、技術文章、PR 說明、commit message 另外照 `references/technical-writing.md`：先選文件類型（教學、操作步驟、參考、說明，一份只一種），句子一句一事、條件放在步驟前、寫真實名稱；`/wrap` 寫 commit message 時也讀它，格式仍以 repo 自己的歷史為準。

**不適用**
- 寫完要 commit／push 的收尾 → `/wrap`
- 把來源消化成筆記 → `/learn`、`/read`

**非互動驅動**　`loop=drivable`。

**來源**　去 AI 腔的部分（Direct language 段的「講機制不講感覺」、writing-principles 的中英共通五條與 en 7–10）改編自 Cursor pstack 的 unslop；技術寫作規則改編自 technical-writing（MIT），見 `plugins/baransu/skills/write/NOTICE.md`。
