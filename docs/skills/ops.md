# 維運家族：wrap · swarm · health · lint · evolve · codex-skill-transfer

<img src="../images/family-ops.png" width="320" alt="維運家族概念圖">

> 讓工作跑完、收好每一輪、照顧工具本身：派蜜蜂、收工、體檢、磨 skill、兩個平台對齊。

[← 回文件索引](../README.md)

---

## `/wrap`

Claude Code：`/baransu:wrap`　Codex：`$baransu:wrap`

**用途**　session 收尾：歸檔工作檔、commit、push、清理 worktree。

**什麼時候用**
- 一輪工作結束要收工。
- 觸發語：`/wrap`、收工、上傳收尾、結束這輪。
- 參數：`[目標分支…]`——可以一次給多個（例如 `/wrap uat main`）。目前分支照樣 push，再依序從它單向併入每個目標並 push；不會把目標併回目前分支，目標之間也不互併。

**步驟**
1. 偵測：沒有 git 的專案在搬任何檔案之前就直接失敗（否則歸檔的檔案沒有 commit 可錨定）。
2. 歸檔：`.claude/` 下的 baransu 工作目錄（`read`／`learn`／`draw`／`design` 的成品，以及 `hypothesis`、`lint`、`verify`、`prove-it` 的食譜、功能地圖與重播除外；這些進專案的 git，commit 時一起提交，只有 `.claude/verify/results/` 的印章不進），搬到主工作樹的 `.claude/archived/`（在 worktree 裡跑也一樣，拆 worktree 時不會被一起刪掉）；這個目錄透過 repo 共用的 `.git/info/exclude` 忽略，只留本機。只有名稱衝突時才加時間戳。
3. commit 前先在本機整合上游。
4. commit：身分依這個 repo 最近的 commit 作者和遠端的主機、擁有者判斷，跟 git config 不一致時以判斷結果為準、判斷不出來就停下來問；訊息沿用 repo 過去的格式和語言，不加 `Co-Authored-By`；擬好後照 `/write` 的技術寫作規則（`references/technical-writing.md` 的 commit message 與句子兩節，加上 writing-principles）逐句修過，修完的才是要 commit 的版本。
5. push 目前分支；有目標分支時，逐一併入並 push。合併有衝突就在那次合併裡自己解（兩邊都要的都留、算得出來的值重算），通過跟步驟 3 同一套檢查才 commit；只有兩邊意圖互相矛盾時才停下來，說明哪個檔、哪一段、兩邊各想做什麼。一律 merge，不 rebase。
6. 在 worktree 中執行且工作已確認在 origin 上：移除 worktree，並以 `git branch -D` 刪掉分支（push 後本機分支視為未合併，`-d` 一定失敗）。

**產出**　主工作樹 `.claude/archived/` 下的本機歸檔、有非歸檔變更時的一筆 commit、繁中收工報告（歸檔數、commit 身分、commit 訊息或「跳過」、上游整合結果、push 目標與每個目標的併入結果、worktree 清理狀態）。

**不適用**　寫文案 → `/write`；審查產出 → `/review`。`/wrap` 只做收尾，除了修 commit message 不寫作。

**非互動驅動**　`loop=assisted`。

---

## `/swarm`

Claude Code：`/baransu:swarm`　Codex：`$baransu:swarm`

**用途**　很多蜜蜂、一隻蜂后：這個 session 當蜂后，排看板、做決定、讓每隻閒著的蜜蜂都有事做，自己不動手；蜜蜂是背景 agent，一隻做一件。兩隻蜜蜂不碰同一樣東西，有空位又有事可做就不准閒著，沒證據的不算完成。

**什麼時候用**
- 一件工作可以拆成好幾件同時做；或想讓幾隻蜜蜂各做一版、挑最好的。
- 觸發語：`/swarm`、swarm 下去、分頭做、平行處理、派幾隻、fan out。
- 參數：`<目標>`

**巢**　排工作先接手已經存在的：你在這一輪之前設好的角色、規矩、還在跑的蜜蜂，每一項都要有位置，沒放就寫明原因。巢是一個 SQLite 檔 `.claude/swarm/<slug>/nest.db`，只能透過共用的巢程式 `_shared/scripts/nest/nest.mjs` 讀寫：程式的指令就是協定允許的每一步，不合法的直接拒絕並說原因，每次變動印一行給你看；記每件任務的相依、路徑、驗收指令、可用的模型清單、狀態、在等誰與問題，也記每隻蜜蜂的回報、每筆發現和決策紀錄。蜂后和每隻蜜蜂都只拿自己需要的那一小塊，不讀別人的整份產出。一件任務的大小是「一隻蜜蜂一次做完、能被證明」；太大就拆，而且直切（每塊能各自驗收），不要按層橫切。被壓縮或換新對話時，從巢重建，不翻對話。

**兵種**　蜜蜂一律無頭啟動（沒有視窗、沒有提示，輸出寫到檔案），不管在哪個環境。每件任務帶一份模型清單，照順序往下換：某個模型額度用完或連兩隻沒做事，就自動換下一個。偵察蜂只讀，把每筆發現連同引用的行寫進巢；找東西的工作派兩隻不同模型、互相看不到的偵察蜂各看一遍（一強一便宜），兩隻都指到的地方幾乎都是真的。工蜂在自己的路徑裡做一件事，「給目標與驗收」的交 Codex、要照精確步驟做的交 Claude。審查蜂在最後審一次：從巢裡一筆一筆拿別的模型寫的發現，只判斷作者有沒有把檔案讀對；改程式的工作則由另一家模型透過 `/review` 審。寫手蜂寫給人看的摘要，每一項都要提到。量測蜂一次只有一隻，在凍結的程式上跑。專案有 `.claude/lint/` 時有一隻 Lint 蜂，把出現第二次的錯和環境壞掉的原因寫成檢查，`.claude/lint/` 歸它管。

**循環**　排好巢（目標、標準、任務）→ 在背景跑 `run`：它補滿空位（先派依賴鏈最長的）、啟動蜜蜂、蜜蜂結束就收，只在需要蜂后時才回來（有蜜蜂提問、任務變成缺口、回報沒有指令可驗、模型被換下、沒事可派、全部做完）→ 蜂后處理那件事，再跑 `run`。蜜蜂的工作都進來後審一次；審出來的問題各自成為新任務，修完只複查一次，之後還有的寫進報告。

**驗收與回報**　會改東西的任務要寫驗收指令：蜜蜂回報時由巢自己跑，通過才算完成，蜜蜂不能自己說做完了。蜜蜂只拿到一行指令，巢把任務說明、規則和回報方式印給牠；回報寫進巢（做了什麼、跑過的指令與輸出），自己開的背景工作沒跑完不准收工。巢收下發現或回報之前會先跑登記的檢查，內建一條：引用的字要真的在那一行；檢查可以由 Lint 蜂增減。

**出事時**　驗收沒過或蜜蜂沒回報就換新蜜蜂再試一次，換人前先停掉牠留下的程序；蜂群在 wrap 之前結束，裡面的決定都還能改，所以做法、設計、取捨和這一輪裡的操作（重啟蜂群自己開的程序、釋放記憶體、重試、重排）都由蜂后決定，用 `log` 寫進巢裡的決策紀錄（一個決定一行：時間、階段、決定、原因、證據、結果，只能往後加，錯了加一行取代），你在 wrap 前看紀錄；只有收不回或碰到這輪以外的事（刪不是這輪產生的資料、帳號、部署、對外發訊息）才等你，同時有幾件就合成一則、附建議與風險，其他任務照跑；「什麼算數」標準沒寫到的也不由蜜蜂或蜂后決定，審查蜂標成不確定，收集起來問你一次，答案寫回標準；權限提示不算決定，蜂后照常核准，系統還是跳提示時告訴你去哪裡按，重複出現就附上可加的允許規則；同一次嘗試第二次提問就換新蜜蜂；環境壞了，修理排成一件任務、原因交 Lint 蜂寫成檢查，不扣嘗試；同一類錯第二次出現也交給 Lint 蜂；太大就拆；兩次失敗記為缺口，依賴它的跟著變缺口。

**產出**　蜜蜂改的檔案（你沒說就不 commit）、巢、一份用你的語言寫的報告（每件任務的狀態與證據、寫手蜂的摘要、標成不確定等你決定的發現、整份決策紀錄（收尾前先對照這個 session 的對話稽核一次，再請另一家模型看過，報告最後附「注意事項」並寫明是哪個模型看的）、缺口與原因、審查結論、實際跑的模型和被換下的模型、等你決定的事）。`/wrap` 收工時歸檔 `.claude/swarm/`。

**證明**　協定由 `/hypothesis` 用 TLA+ 驗過：不管事件怎麼排，不會無聲卡死、有事可做不會閒著、壓縮不會遺失回報（範圍內窮舉，13 個故意弄壞的版本都被抓到）。

**不適用**　單一小任務交給便宜模型 → delegate；同一個形狀畫兩版 → `/draft`；只讀審查 → `/review`。

**非互動驅動**　`loop=assisted`（只有你該做的決定、被擋下的破壞性步驟會停下來）。

---

## `/health`

Claude Code：`/baransu:health`　Codex：`$baransu:health`

**用途**　體檢專案的 agent 配置與 AI 可維護性：五層審計，預算姿態先行，依證據與風險校準、不依 repo 大小。

**什麼時候用**
- 懷疑 agent 不聽指令、配置漂移、hooks 沒生效、MCP 壞了、驗證缺失、程式碼在 AI coding 下逐漸腐化。
- 環境急診的預設分派：某個 skill 需要的 CLI／SDK 沒裝、command not found（預設修法＝官方一步全域安裝）。
- 同一個錯一直被你糾正（「又犯同樣的錯」「一直糾正」「讓它別再犯」）：只跑「錯誤類別」這一層，假設每個貢獻者都是只看得到自己打開的檔案、會照抄最近例子的 agent：讀最近的 commit 與 revert（含一週內重修同一段）、review 意見（含 hunt 紀錄與 `/wrap` 歸檔到 `.claude/archived/` 的）、agent 指令檔、程式裡解釋繞路做法的註解，再加上你在對話裡的糾正（抽樣最近二十段對話的開頭，Codex 版讀 Codex 自己的對話檔）；最多列三類、附原文，你先否決不成立的。每一類從最高層找擋法（結構：每份狀態一個擁有者、每件事一種做法、藏起內部讓錯的 import 失敗、手動同步的清單改成單一來源、刪掉 agent 會照抄的舊寫法 → 型別 → lint → 測試（同時修掉或刪掉「行為壞了還會過」或「只改內部就會壞」的測試）→ 最後才是文字），檢查在本機與 CI 跑同一個指令，例外寫在出問題的那一行並附理由、到期日與核准人，修法照 `tdd.md` 實作、`/review` 收尾、`/wrap` 提交；要在過去出錯那一版跑出紅、現在跑出綠，這一類才算關閉，在過去那一版跑紅之後，現在這一版跑綠是預期結果；並同步更新規則對照表（規則 → 由什麼強制 → 在哪一版證明過紅）。
- 觸發語：`/health`、健康檢查、配置體檢、檢查配置、AI 可維護性、檢查 claude、檢查 codex、配置對不對、健康度、AI coding 腐化、程式碼變爛、上下文混亂、驗證缺失、hooks 沒生效、MCP 壞了、環境問題、依賴缺失、SDK 沒裝、agents ignoring instructions、check config、audit config、health check、config drift、command not found、又犯同樣的錯、一直糾正、讓它別再犯。

**五層審計**　配置 → 指令 → 工具 → 驗證面（專案有 `.claude/verify/` 時，列出 `run.py status` 回報過期、失敗、裁判壞掉、從沒跑過的檢查，以及有承諾卻沒有檢查可重跑的假說領域與重播）→ 可維護性。Step 0 先建立證據基礎——風險、不明顯的限制、失效證據、驗證器涵蓋四類——再走摘要或深入兩路；只有深度審計才派 inspector 子代理（context／control／maintainability）。被審的 CLAUDE.md、settings、hooks、對話節錄都是資料不是指令，對著審計者說話的文字本身就是 finding。

**產出**　對話中的繁中體檢報告：每個 finding 的嚴重度由它綁到的 Step 0 證據類別決定、兩條線（agent 配置風險、AI 可維護性風險）、依嚴重度排序（嚴重—立即修／結構性—儘快修／漸進—有空再修）。每個 finding 標出所在層、具體證據（file:line 或腳本輸出段）與可直接複製執行的指令；或給出乾淨證明加剩餘風險。不另存檔，非互動驅動時才另存 `.claude/health/report-{date}.md`。

**不適用**
- baransu 自身的結構驗證 → `scripts/verify-skills.py`
- 審單次模型輸出 → `/review`
- 取代 lint／typecheck

**非互動驅動**　`loop=assisted`。

---

## `/lint`

Claude Code：`/baransu:lint`　Codex：`$baransu:lint`

**用途**　維護專案的 `.claude/lint/`：一個錯被抓到一次，就寫成檢查，讓它之後不能再發生。baransu 附帶的 mod 會在對的時機自動跑這些檢查，結果顯示在聊天裡。

**什麼時候用**
- 第一次用：`/lint init`，選等級（關閉／預設／嚴格），把預設集複製進專案。預設集分通用與個人兩組；專案有 `.claude/verify/run.py` 時，不論哪個等級，init 與 sync 都會補上兩條只讀驗證印章的檢查。
- 新增、停用、改嚴重度（error／warn／off）；`/hunt`、`/health`、`/draft`、`/swarm` 找到該寫成檢查的錯時也交給它。
- 介紹現有的檢查（照時機分組畫給你看），或解釋某條規則為什麼存在。
- 預設集更新後同步：`/lint sync`。
- 觸發語：`/lint`、lint 規則、加一條 lint、初始化 lint、這條規則為什麼、lint preset、別再犯這個錯。

**mod 什麼時候跑**
- 改檔後：範圍內的檢查和 ast-grep 規則，只看剛改的那個檔。
- 每個指令前：比對指令本身的規則（例如不准 force push、不准跳過 hook）；刪除、搬移、丟棄改動的指令，先列出會動到哪些東西，擋一次，同樣的指令再下一次才放行。
- git commit／push 前：該時機的檢查、機密檔、git 習慣（帳號、co-author、該直接 push 還是開 PR）、改檔後有沒有 build 或測試過、是不是最新版；有 error 就擋下這次指令。專案有 `.claude/verify/run.py` 時，commit 前只讀驗證印章：有檢查過期、失敗或沒跑過就警告（不擋）；lint 自己不跑模型，重跑要在 session 外 `python .claude/verify/run.py quick`。
- 結果的樣子：lint 卡片畫在對話裡那個工具呼叫底下。擋下或暫停的指令只畫卡片（取代錯誤文字），照常執行的指令則是原本的結果加上底下的卡片；桌面版用 SVG 盾牌圖示（擋下時外圈脈動、暫停時符號明暗閃爍）。模型寫錯語言時也會標出來。
- `/wrap`、`/review` 前：全部 `done` 檢查、整個專案的 ast-grep，以及「最後一次改檔後跑過哪些指令、有沒有 review 過」；結果寫在 skill 文字最前面，`/wrap` 遇到 error 會停（驗證印章沒有全部通過、或跟不上目前的程式，也算 error），`/review` 只當成紀錄讀。
- session 開始：提醒已合併卻沒清掉的 worktree，並把 repo 的 git 習慣交給模型。
- 你糾正模型時（「又犯」「不是這樣」「說過了」）：聊天裡標一句，模型修完後要判斷這個錯能不能寫成 lint，能就交給 `/lint`。

**產出**　專案的 `.claude/lint/`（`config.toml`、`sets/baransu/` 預設合集、`sets/local/` 自己的合集、`rules/<id>.yml`、`sgconfig.yml`）。`/wrap` 不會歸檔它。格式在 `plugins/baransu/skills/lint/references/format.md`。

**不適用**　找根因 → `/hunt`；體檢 agent 配置 → `/health`。

**非互動驅動**　`loop=not-drivable`。

---

## `/evolve`

Claude Code：`/baransu:evolve`　Codex：`$baransu:evolve`

**用途**　把既有 SKILL.md 對著固定標準一輪輪磨好，只保留確有改進的改動。

**什麼時候用**
- 想改善、評分或演化一份既有的 SKILL.md。
- 觸發語：`/evolve`、優化 skill、skill 評分、演化 skill、幫我改 skill、optimize skill、improve skill quality、evolve a skill。

**運作方式**　只能向前轉的棘輪，每一處改動都沿「現象 → 影響 → 根源 → 基石 → 驗證」追到底：
- 固定 9 維評分標準（第 3 維：正面定義勝過補上的禁止句；第 4 維：每條都講清楚誰對什麼做事；第 5 維 Economy：同樣的決定，短的贏）。
- 每輪 diagnostician 交一筆 finding——觀察到的現象、它害到使用者的哪個結果、肇事條文與它當初要解的問題，再寫一份不含答案、不含案例字眼的 brief；找不到時 `finding: none` 是合法結果。
- 三位互相看不到的種子作者照同一份 brief 各寫一版基石（新增、刪除、合併、修改或保持，並寫一行為什麼選這種），洗牌後由一位全新的評審盲選，只有勝者往下走。
- 機械閘：只加不刪的候選，只有在沒有任何條文解釋得了這個現象時才放行；新增的字含考題的禁用字就退回；勝者再過結構閘。
- 能實跑的 skill 用固定的考試範本、已知答案的考題各考兩次：答案只給評分的人，考生和種子作者都看不到；兩次的一致性、雜訊範圍、時間和 token 都記下來。
- 三位全新的盲評 judge 判定為嚴格進步，而且找回不輸、花費不增（超出雜訊才算數），才保留，否則還原快照；沒經過考試的刪除與合併標「未經消融」。
- 否證判準：一條條文規定的工作只花時間、換不到結果，就證明這個看法不對——拿掉它，而不是再加強；下一次從最近一個已知可行的 checkpoint（之前的快照，或使用者指定的簡單對照組）重新看它怎麼做，再換方向出發。
- 每個決定在 `decisions.tsv` 記一行並附證據，收尾時對帳；held-out 驗證；採納與否是 Authorization PAUSE，由使用者決定。

**產出**　`.claude/evolve/<slug>/` 演化包：`report.md`、`results.tsv`、`log.md`、`decisions.tsv`、`held-out.md`、有考試時的 `exam/`、收斂曲線與成果卡 `card.html`（零採納時可省略成果卡並在 `report.md` 註記）。

**不適用**
- 從零撰寫新的 SKILL.md → 直接撰寫，那是 authoring 不是演化
- 決定一個 skill 該不該存在 → `/think` 存廢判決（Kill / Keep / Pivot）

**非互動驅動**　`loop=drivable`。

---

## `/codex-skill-transfer`

Claude Code：`/baransu:codex-skill-transfer`　Codex：`$baransu:codex-skill-transfer`

**用途**　Claude 版與 Codex 版並列手動維護時，即時查兩邊的官方文件和 Codex 原始碼，用來移植或檢查是否對齊。skill 裡只有方法，以及一份官方沒寫的事實清單；不再附對照表和轉換腳本。

**什麼時候用**
- 一份 skill、plugin 或 marketplace 同時有 Claude Code 與 OpenAI Codex 兩份手動維護的版本，要檢查是否對齊或要移植。
- Claude→Codex 欄位對照問題：`disable-model-invocation`、context fork、`ARGUMENTS`、`plugin.json` 等。
- 觸發語：轉成 codex 版、給 codex 用、port to codex、檢查 codex 版。

**三種模式**

| 模式 | 做什麼 |
|---|---|
| Audit（預設） | 唯讀；輸入一對 Claude／Codex 目錄，輸出落差報告 |
| Port | 依要求修改 Codex 版，改完再做一次 Audit |
| Question | 回答單一對照問題，附來源 |

**做法**　先列出來源實際有哪些元件，記下 `claude --version` 和 Codex 最新 release tag；每種元件去對應的官方頁查，官方文件沒寫的去讀該 tag 的 Codex 原始碼；照 repo 自己的鏡像慣例（baransu 寫在 [AGENTS.md](../../AGENTS.md#codex-copy-conventions)）；只改結構、不改內容，防慣性的停點要搬到 Codex 也停得住的地方。每條規則都附網址或 `path@tag`，查不到就標待查，不憑記憶補。

**產出**　繁中對照報告（一致／需修正／刻意省略／降級風險／待查），以及依要求修改後的 Codex 版。

**不適用**
- 反向移植（Codex→Claude）
- 沒有 Claude 對應版本、全新撰寫的 Codex skill

**存續條款**　這個 skill 帶一條附帶條件：若選用遙測連續三個月零使用，就退役。

**非互動驅動**　`loop=assisted`。
