# 維運家族：wrap · swarm · health · lint · left-shift · evolve · codex-skill-transfer

<img src="../images/family-ops.png" width="320" alt="維運家族概念圖">

> 讓工作跑完、收好每一輪、照顧工具本身：派蜜蜂、收工、體檢、磨 skill、兩個平台對齊。

[← 回文件索引](../README.md)

---

## `/wrap`

Claude Code：`/baransu:wrap`　Codex：`$baransu:wrap`

**用途**　session 收尾：歸檔工作檔、commit、push、清理 worktree。

**什麼時候用**
- 一輪工作結束要收工。
- 像這樣說就好：「好了今天先到這，幫我收一收推上去」「這條分支做完了，合回 main，工作目錄也清乾淨」。
- 參數：`[目標分支…]`——可以一次給多個（例如 `/wrap uat main`）。目前分支照樣 push，再依序從它單向併入每個目標並 push；不會把目標併回目前分支，目標之間也不互併。

**步驟**
1. 偵測：沒有 git 的專案在搬任何檔案之前就直接失敗（否則歸檔的檔案沒有 commit 可錨定）。
2. 歸檔：`.claude/` 下的 baransu 工作目錄（`read`／`learn`／`draw`／`design` 的成品，以及 `hypothesis`、`lint`、`verify`、`prove-it` 的食譜、功能地圖與重播除外；這些進專案的 git，commit 時一起提交，只有 `.claude/verify/results/` 的印章不進），搬到主工作樹的 `.claude/archived/`（在 worktree 裡跑也一樣，拆 worktree 時不會被一起刪掉）；這個目錄透過 repo 共用的 `.git/info/exclude` 忽略，只留本機。只有名稱衝突時才加時間戳。
3. commit 前先在本機整合上游。
4. commit：身分依這個 repo 最近的 commit 作者和遠端的主機、擁有者判斷，跟 git config 不一致時以判斷結果為準；判斷不出來就先不 commit，把可能的身分列給你選；訊息沿用 repo 過去的格式和語言，不加 `Co-Authored-By`；擬好後照 `/write` 的技術寫作規則（`references/technical-writing.md` 的 commit message 與句子兩節，加上 writing-principles）逐句修過，修完的才是要 commit 的版本。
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
- 像這樣說就好：「app 底下每一支都要補測試，分給幾個 agent 同時做」「這件事很大：全部檔案都要加型別、補文件、補測試。你負責分派和驗收，找人一起做」。
- 參數：`<目標>`

**你會看到什麼**　蜂后只在會改變你怎麼想、要什麼、接下來做什麼的時候開口，看板和編制不會念給你聽。想知道做到哪了，叫 `/what-now`。最後給你一份報告，寫給一開始就離開、只看這一份的你：現在能做到什麼、替你把話理解成什麼、哪裡還不夠、哪些沒人驗過、真正要你決定的那幾件。

**誰決定**　蜂群在 wrap 之前結束，裡面的決定都還能改，所以做法、設計和取捨由蜂后決定。你的話有兩種讀法時，牠先照比較可能的那種做，當下就告訴你；你說不是，只重做靠它的那幾件。還原不了、會送出去、動到別人的東西、要放寬檢查的才等你，而且只扣住那一件，其他照跑。

**巢**　蜂后和蜜蜂都不靠對話記事，全記在一個檔案 `.claude/swarm/<slug>/nest.db`：每件任務、證據、發現，和蜂后為什麼這樣決定。所以對話被壓縮或換新對話都接得起來。你想知道某件事當時為什麼那樣選，直接問，牠從巢裡讀給你聽。蜜蜂不能自己說做完了，要通過驗收才算。

**產出**　蜜蜂改的檔案（你沒說就不 commit）、巢，和那份報告。有任務在等你時，巢會留著，等你決定完才關。`/wrap` 收工時歸檔。

**證明**　`/hypothesis` 用 TLA+ 驗過：不管事件怎麼排，不會無聲卡死、有事可做不會閒著、壓縮不會遺失回報。驗到多大範圍，見[紀錄](../../.claude/hypothesis/swarm-protocol/README.md)。

**怎麼做到的**　[swarm/SKILL.md](../../plugins/baransu/skills/swarm/SKILL.md)，巢的指令和狀態在 [nest.md](../../plugins/baransu/skills/_shared/nest.md)。

**不適用**　單一小任務交給便宜模型 → delegate；同一個形狀畫兩版 → `/draft`；只讀審查 → `/review`。

**非互動驅動**　`loop=assisted`。

---

## `/health`

Claude Code：`/baransu:health`　Codex：`$baransu:health`

**用途**　體檢專案的 agent 配置與 AI 可維護性：五層審計，預算姿態先行，依證據與風險校準、不依 repo 大小。

**什麼時候用**
- 懷疑 agent 不聽指令、配置漂移、hooks 沒生效、MCP 壞了、驗證缺失、程式碼在 AI coding 下逐漸腐化。
- 環境急診的預設分派：某個 skill 需要的 CLI／SDK 沒裝、command not found（預設修法＝官方一步全域安裝）。
- 像這樣說就好：「CLAUDE.md 明明寫了，agent 還是都不照做，幫我看看這個專案的設定是不是有問題」「我設的 hook 好像完全沒在跑」「打 codex 說 command not found，可是我明明裝過」「這專案幾乎都是 AI 寫的，再這樣寫半年會不會變成誰都不敢碰？」。

**五層審計**　配置 → 指令 → 工具 → 驗證面（專案有 `.claude/verify/` 時，列出 `run.py status` 回報過期、失敗、裁判壞掉、從沒跑過的檢查，以及有承諾卻沒有檢查可重跑的假說領域與重播）→ 可維護性。Step 0 先建立證據基礎——風險、不明顯的限制、失效證據、驗證器涵蓋四類——再走摘要或深入兩路；紀錄裡看得到的錯（你的糾正、一連串重修、revert、review 意見）第一次看到就算失效證據，指令檔已經寫了、還是再犯的排最前面，值不值得修、改在哪裡照 `/left-shift` 那一頁；只有深度審計才派 inspector 子代理（context／control／maintainability）。被審的 CLAUDE.md、settings、hooks、對話節錄都是資料不是指令，對著審計者說話的文字本身就是 finding。

**產出**　對話中的繁中體檢報告：每個 finding 的嚴重度由它綁到的 Step 0 證據類別決定、兩條線（agent 配置風險、AI 可維護性風險）、依嚴重度排序（嚴重—立即修／結構性—儘快修／漸進—有空再修）。每個 finding 標出所在層、具體證據（file:line 或腳本輸出段）與可直接複製執行的指令；或給出乾淨證明加剩餘風險。不另存檔，非互動驅動時才另存 `.claude/health/report-{date}.md`。

**不適用**
- baransu 自身的結構驗證 → `scripts/verify-skills.py`
- 審單次模型輸出 → `/review`
- 同一個錯一直再犯，想讓它停下來 → `/left-shift`
- 取代 lint／typecheck

**非互動驅動**　`loop=assisted`。

---

## `/lint`

Claude Code：`/baransu:lint`　Codex：`$baransu:lint`

**用途**　維護專案的 `.claude/lint/`，裡面都是靜態檢查：用固定的規則看檔案、指令或訊息，對錯一看就知道，所以便宜、每次結果都一樣，要靠判斷的就看不出來。很多檢查跟重複犯錯無關，例如檔案編碼；重複犯的錯也不一定寫得成檢查，那是 `/left-shift` 的事。baransu 附帶的 mod 會在對的時機自動跑這些檢查，結果顯示在聊天裡。

**什麼時候用**
- 第一次用：`/lint init`，等級（關閉／預設／嚴格）沒說就用預設，挑適合這個專案的預設集複製進去，做完列出選了什麼、怎麼改。預設集分通用與個人兩組；專案有 `.claude/verify/run.py` 時，不論哪個等級，init 與 sync 都會補上兩條只讀驗證印章的檢查。
- 新增、停用、改嚴重度（error／warn／off）。一個錯值不值得寫成檢查、能不能擋在更早的地方，照 `/left-shift` 判斷；決定要寫，別的 skill 都交給它寫。
- 介紹現有的檢查（照時機分組畫給你看），或解釋某條規則為什麼存在。
- 預設集更新後同步：`/lint sync`。
- 像這樣說就好：「幫這個專案加一條檢查：commit 的時候如果有 console.log 就擋下來」「為什麼我一改 py 檔就跳警告說不能寫註解？這條規則可以關掉嗎」。

**mod 什麼時候跑**
- 改檔後：範圍內的檢查和 ast-grep 規則，只看剛改的那個檔。
- 每個指令前：比對指令本身的規則（例如不准 force push、不准跳過 hook）；刪除、搬移、丟棄改動的指令，先列出會動到哪些東西，擋一次，同樣的指令再下一次才放行。
- git commit／push 前：該時機的檢查、機密檔、git 習慣（帳號、co-author、該直接 push 還是開 PR）、改檔後有沒有 build 或測試過、是不是最新版；有 error 就擋下這次指令。專案有 `.claude/verify/run.py` 時，commit 前只讀驗證印章：有檢查過期、失敗或沒跑過就警告（不擋）；lint 自己不跑模型，重跑要在 session 外 `python .claude/verify/run.py quick`。
- 結果的樣子：lint 卡片畫在對話裡那個工具呼叫底下。擋下或暫停的指令只畫卡片（取代錯誤文字），照常執行的指令則是原本的結果加上底下的卡片；桌面版用 SVG 盾牌圖示（擋下時外圈脈動、暫停時符號明暗閃爍）。模型寫錯語言時也會標出來。
- `/wrap`、`/review` 前：全部 `done` 檢查、整個專案的 ast-grep，以及「最後一次改檔後跑過哪些指令、有沒有 review 過」；結果寫在 skill 文字最前面，`/wrap` 遇到 error 會停（驗證印章沒有全部通過、或跟不上目前的程式，也算 error），`/review` 只當成紀錄讀。
- session 開始：提醒已合併卻沒清掉的 worktree，並把 repo 的 git 習慣交給模型。
- 你糾正模型時（「又犯」「不是這樣」「說過了」）：聊天裡標一句，模型修完後照 `/left-shift` 看下一個 agent 會不會再犯；會，就改它一定會經過的最早那一點，寫成 lint 是其中一種。

**產出**　專案的 `.claude/lint/`（`config.toml`、`sets/baransu/` 預設合集、`sets/local/` 自己的合集、`rules/<id>.yml`、`sgconfig.yml`）。`/wrap` 不會歸檔它。格式在 `plugins/baransu/skills/lint/references/format.md`。

**不適用**　找根因 → `/hunt`；體檢 agent 配置 → `/health`；一個錯該擋在哪裡 → `/left-shift`。

**非互動驅動**　`loop=not-drivable`。

---

## `/left-shift`

Claude Code：`/baransu:left-shift`　Codex：`$baransu:left-shift`

**用途**　回頭看當前專案的工作是照什麼步驟、什麼順序做的，把該先做卻排在後面的移到前面。下一個 agent 就算沒看過這段對話，也能第一次就做對。只看當前專案：放在專案裡的 skill 算它的，裝進來的 plugin（連同它帶來的 skill）和工具不算，它們出的毛病只在回報裡寫一句，不去翻原始碼。

**什麼時候用**

- 報錯、被擋、繞路、等很久、被要求重做，或得停下來問使用者。事情辦完了，想知道從同一個起點再做一次，哪裡還會卡住。
- 同一個錯一直被你糾正。
- 像這樣說就好：「你又忘記先跑 build 了，這已經是第三次。想辦法讓以後不要再發生」「這陣子 agent 最常把時間浪費在哪些事情上？」。它不會在做完別的事之後自己打開，要它看就開口問，或打 `/left-shift`。

**步驟**

1. 把這次的步驟照順序排出來。哪一步做了兩次、要退回去，或讓你等，就找出本來該排在它前面的是哪一步。根因在寫著這個順序的地方：專案自己的 skill、README、腳本或指示檔。往前移的步驟以後每次都要做，所以便宜的先看，又貴又少用到的留在原位。
2. 先看再踩一次的後果有多嚴重。再拿表上的「九十天賠幾分鐘」和「九十天拉回使用者幾次」，乘上這個修法真的擋得住的比例，跟修好它的代價比。只跟這次有關的，或代價比省下的還大的，就放過。例外是不能還原或會傷到別人的：第一次看到就修，不管划不划算。
3. 找出下一個 agent 一定會經過的地方。先想能不能讓坑消失，第一件事是查工具自己解決了沒有：新版本、設定、更新紀錄。做不到，再依序考慮事前講、動手時擋、事後驗。要寫一句很多 agent 都會讀到的話，先想哪種工作正好靠它要禁止的那件事活著：叫人別停下來問，本來就是要問的討論也會跟著安靜。所以寫明是在哪種情形學到的，也寫出那種工作照常怎麼走。這種地方一進一出：每一句會存在，都是因為有人看不到某件事，先找補同一塊的那一句，兩句合成更接近根因的一句；找不到，就挑一句已經沒有人會踩的拿掉。
4. 改完看隔天起才開始的 agent，從同樣的起點出發，能不能第一次就過。根因已經消掉的，或很少 agent 會遇到的坑，不用等：把當初的失敗重做一次。重做的那個 agent 一樣拿得到你的檔案和帳號，所以只給它系統暫存目錄底下的一個資料夾，出不去，也不接你的連接器，看完結果就把資料夾刪掉。別放在對話自己的暫存資料夾裡：Claude Code 不會載入那裡的 `CLAUDE.md`，要測的字根本沒送到。很多 agent 都會讀到的話，再拿最可能被它帶歪的那種工作跑一次，結果要跟沒有那句話時一樣。

想知道先修哪個坑、一個坑實際長什麼樣、修完有沒有用，或一條新檢查會擋掉什麼，就跑 `pits.py`，把 `<skill>` 換成 `left-shift` 的目錄。四行依序是：列出最貴的坑、看一個坑的真實失敗、比較修正前後、拿檢查重播過去的指令。預設看最近九十天，要換期間就加 `--since YYYY-MM-DD --until YYYY-MM-DD`。

```sh
python3 "<skill>/scripts/pits.py"
python3 "<skill>/scripts/pits.py" --pit <name>
python3 "<skill>/scripts/pits.py" --pit <name> --fixed YYYY-MM-DD
python3 "<skill>/scripts/pits.py" --replay <file.py>
```

`<name>` 用表裡的坑名，或直接貼畫面上那行錯誤；只發生過一次的也找得到。被檢查擋下來的，坑名是檢查 ID（如 `grep_r`、`destructive-preview`）；執行失敗的，坑名是整理過的錯誤短句（如缺少 PDF 工具時，坑名裡會有 `pdftoppm`）。同一個原因被幾條檢查抓到，就分成幾列，要加起來看；同一個呼叫被兩條檢查擋下，兩列都會算，所以加起來是上限。

有兩列不是錯誤：

- `front-wait`：主對話被一個前景指令卡住超過五分鐘，不管那個指令在做什麼。要比五分鐘再多十秒才算，所以剛好在五分鐘時結束或被移到背景的，不在裡面。分鐘數是卡了多久；當時有別的事能做，才算賠掉。
- `asked-and-waited`：一輪停在一個問題上，後來有人回答。沒有人參與的執行不算。做完順口問的也算在內，先用 `--pit` 看幾個再信總數。

**產出**　問題出在哪份 README、哪個工具、哪份指示檔或哪條檢查，就直接改那裡。這個 skill 不另存檔案。`pits.py` 只讀本機的 Claude Code 對話紀錄，不寫檔。不加參數時，先列出這段期間跑了幾個 agent，再把最貴的坑排在前面。Markdown 表格的欄位是「坑｜踩到／經過｜九十天踩幾次｜九十天賠幾分鐘｜九十天拉回使用者幾次｜修好後幾個都沒踩才算解決」。

只加 `--pit <name>`，會印出那個坑的那一列，再從這段期間平均挑最多十次真的失敗，每次一行：日期、主對話或子代理、賠了幾秒、指令或檔案、錯誤裡第一句看得出原因的話。`asked-and-waited` 沒有指令，改印 agent 那段話的結尾。坑是一條檢查時，多一行寫被擋的呼叫有幾個被同一個 agent 原樣再送一次。

再加上 `--fixed`，拿修正日以前的 agent，跟隔天起才開始的比；當天和早就在跑的都不算。同一個專案、同一種 agent 才互相比：有人在場的對話、程式自己開的、子代理，三種分開；worktree 算在它的專案裡。它會寫出照以前的比例本來會有幾個踩到、實際幾個，最後一行是結論：

- **解決了**：之後至少 30 個有以前可以比的 agent 經過，一個都沒踩，而且照以前的比例，靠運氣做到的機會不到二十分之一。表格最後一欄是大約要幾個，前提是它們做事的地方跟以前那些一樣。
- **變好了**：踩到的比照以前的比例該有的少，靠運氣的機會不到二十分之一。
- **沒變**：經過的夠多，看得出有沒有少一半，結果沒有。
- **還看不出來**：經過的還太少。

加上 `--replay`，檔案裡要有 `stops(tool, call)`，會擋的就傳回真。它會列出過去的 Bash 和 PowerShell 呼叫有幾個、會擋幾個，再挑十個給你看擋得對不對，太長的指令會截短；加 `--all` 就全部列出來，不截短。要說一條檢查只是改準、不是放寬，得先把舊的會擋、新的放行的那些全部看過。

`--pit <name>` 和 `--replay` 印的都是真的指令，不要寫進會提交的檔案。

**不適用**　追查這次為什麼失敗 → `/hunt`；在專案裡寫一條檢查 → `/lint`；體檢專案的 agent 配置 → `/health`。

**非互動驅動**　`loop=not-drivable`。

---

## `/evolve`

Claude Code：`/baransu:evolve`　Codex：`$baransu:evolve`

**用途**　把既有 SKILL.md 對著固定標準一輪輪磨好，只保留確有改進的改動。

**什麼時候用**
- 想改善、評分或演化一份既有的 SKILL.md。
- 像這樣說就好：「skills/weekly-report 那個 skill 常常漏步驟，幫我把它改好」「weekly-report 的 SKILL.md 太囉嗦了，縮短，但效果不能變差」。

**運作方式**　只能向前轉的棘輪，每一處改動都沿「現象 → 影響 → 根源 → 基石 → 驗證」追到底：
- 固定 9 維評分標準（第 3 維：正面定義勝過補上的禁止句；第 4 維：每條都講清楚誰對什麼做事；第 5 維 Economy：同樣的決定，短的贏）。
- 每輪 diagnostician 交一筆 finding——觀察到的現象、它害到使用者的哪個結果、肇事條文與它當初要解的問題，再寫一份不含答案、不含案例字眼的 brief；找不到時 `finding: none` 是合法結果。
- 三位互相看不到的種子作者照同一份 brief 各寫一版基石（新增、刪除、合併、修改或保持，並寫一行為什麼選這種），洗牌後由一位全新的評審盲選，只有勝者往下走。
- 機械閘：只加不刪的候選，只有在沒有任何條文解釋得了這個現象時才放行；新增的字含考題的禁用字就退回；勝者再過結構閘。
- 能實跑的 skill 用固定的考試範本、已知答案的考題各考兩次：答案只給評分的人，考生和種子作者都看不到；兩次的一致性、雜訊範圍、時間和 token 都記下來。
- 三位全新的盲評 judge 判定為嚴格進步，而且找回不輸、花費不增（超出雜訊才算數），才保留，否則還原快照；沒經過考試的刪除與合併標「未經消融」。
- 否證判準：一條條文規定的工作只花時間、換不到結果，就證明這個看法不對——拿掉它，而不是再加強；下一次從最近一個已知可行的 checkpoint（之前的快照，或使用者指定的簡單對照組）重新看它怎麼做，再換方向出發。
- 每個決定在 `decisions.tsv` 記一行並附證據，收尾時對帳；有 held-out 題目就用它驗證；寫回原檔要你點頭，沒有事先授權時其他都做完，只留 diff 等你採納。

**產出**　`.claude/evolve/<slug>/` 演化包：`report.md`、`results.tsv`、`log.md`、`decisions.tsv`、有 held-out 題目時的 `held-out.md`、有考試時的 `exam/`、收斂曲線與成果卡 `card.html`（零採納時可省略成果卡並在 `report.md` 註記）。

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
- 像這樣說就好：「skills/weekly-report 我在 Codex 上也想用，幫我弄一份」「我們有一份 Claude 的 skill 和一份 Codex 的，幫我看 Codex 那份有沒有跟上」。

**三種模式**

| 模式 | 做什麼 |
|---|---|
| Audit（預設） | 唯讀；輸入一對 Claude／Codex 目錄，輸出落差報告 |
| Port | 依要求修改 Codex 版，改完再做一次 Audit |
| Question | 回答單一對照問題，附來源 |

**做法**　先列出來源實際有哪些元件，記下 `claude --version` 和 Codex 最新 release tag；每種元件去對應的官方頁查，官方文件沒寫的去讀該 tag 的 Codex 原始碼；照 repo 自己的鏡像慣例；只改結構、不改內容，防慣性的停點要搬到 Codex 也停得住的地方。每條規則都附網址或 `path@tag`，查不到就標待查，不憑記憶補。

**產出**　繁中對照報告（一致／需修正／刻意省略／降級風險／待查），以及依要求修改後的 Codex 版。

**不適用**
- 反向移植（Codex→Claude）
- 沒有 Claude 對應版本、全新撰寫的 Codex skill

**存續條款**　這個 skill 帶一條附帶條件：若選用遙測連續三個月零使用，就退役。

**非互動驅動**　`loop=assisted`。
