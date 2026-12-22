# 假說：agy adapter 每個事件起一支新程式、工具後的話改走 outbox，lint 欠模型的話仍然恰好送到一次、送對對話

- **使用者要拿它做什麼**：一開始是決定 agy-lint 的骨架能不能照那個形狀填實作（設計期，骨架的說明檔已歸檔、不在 repo）；8.69.1 起描述的是實作本身，拿來在改 agy adapter 之後確認這些規則還在。
- **理想**：agy 上每件該提醒模型的事都恰好提醒一次、送到產生它的那個對話；擋一次的放行只給看過理由之後的同一個動作；一輪被留住的次數不超過引擎的上限；使用者每送一則訊息就是新的一輪；hook 自己出事時一律放行，也不讓 lint 從此停擺。任何事件順序、任何平行交錯、任何一支 hook 在任何一步被殺或卡住都一樣。
- **已證明**（範圍內，見「範圍」）：改過兩處的骨架（PostToolUse 先寫檔再回答、過了時限就不寫）守住全部規則，帶三個寫明的例外——hook 死掉時放行（A4）、每死一支多送一次（A2）、每死一支 Stop 多留一次（T1）。 8.69.1 加上：子代理結束、或主對話真正閒下來之後，狀態檔裡沒有那個子代理的東西（E1，在沒有 hook 被殺也沒有等不到鎖的情況下）。
- **最好可能**：hook 會死，死掉的 hook 送不了話也記不了帳，所以「恰好一次」做不到；每死一支最多多送一次、多留一次，是「先回答再寫檔」這個順序能做到的最好，也都有實際的例子碰到這個界線（`tools-a2-tight`、`turns-t1-tight`）。這個論證是我自己的，沒有另外的讀者看過。
- **差距**：還能改進，有三處已知更好的做法沒做——P1（回收卡住會刪掉新鎖）、P4（寫回失敗被吞掉）、P2 剩下的那一段（PostToolUse 在跑檢查途中被殺）。前兩處在 Codex 現有的程式裡就有。
- **主張與量詞**：在所有事件順序、所有平行 hook 程式的交錯、任何一支 hook 程式在任何一步被終止或卡住的情況下，A1–A6 與 O1–O3、T1–T2 守住；在沒有 hook 被殺、沒有等不到鎖的執行裡，E1 守住。
- **規則確認**：已確認（使用者 2026-12-18：「確認，兩邊都驗」）
- **涵蓋的對象**：`plugins/baransu/hooks/adapters/agy/main.ts`（`main`、`on.*`、`prelude`、`follow`、`endSubagent`、`Saved`）、`plugins/baransu/hooks/adapters/agy/wire.ts`（`Replies`、`encode`）、`plugins/baransu/hooks/adapters/process/turn.ts`（`underLock`、`Turn`）、`plugins/baransu/hooks/adapters/process/conversations.ts`（`hold`、`take`、`releaseStale`、`settle`、`end`）、`plugins/baransu/hooks/adapters/process/listen.ts`（`listening`、`stillListening`）、`plugins/baransu/hooks/adapters/process/store.ts`（`SessionFile`）、`plugins/baransu/hooks.json`。8.69.1 起這些是實作，不再是骨架。
- **描述的版本**：8.70.1 工作樹（2026-12-22）；8.69.1 之後 `main.ts` 只改了一處，在模型之外：指令失敗時不算讀到 SKILL.md
- **定稿雜湊**（sha256 前 16 碼）：

```
ae6e73cad073bc21  model/AgyHooks.tla
07ac6cf5b7fee456  model/AgyRules.tla
cc81feeb9d9043a7  model/check.py
c3226346cc84c0eb  model/quick.py
b0cc7fb5bdb63413  plugins/baransu/hooks/adapters/agy/main.ts
89cd39fc5feffded  plugins/baransu/hooks/adapters/agy/wire.ts
764c908a4c6da7cd  plugins/baransu/hooks/adapters/agy/ports.ts
5551dd5c6066cb83  plugins/baransu/hooks/adapters/process/turn.ts
1c2ad2306affdda6  plugins/baransu/hooks/adapters/process/conversations.ts
6a2316780014b4f3  plugins/baransu/hooks/adapters/process/listen.ts
2ed3c8f8f6a430b8  plugins/baransu/hooks/adapters/process/store.ts
08887ef7af47ad2b  plugins/baransu/hooks.json
```

- **重跑**：`python .claude/verify/run.py quick agy-lint-state/state`（三段主情境、不殺程式的整段、對話結束的兩項，加五個弄壞的版本，約一分鐘）；完整 37 項：`cd model && python check.py`，約三分半，超過快速檢查的上限所以不在裡面

## 這一塊在做什麼

```mermaid
sequenceDiagram
  participant A as agy
  participant H as hook（每個事件一支）
  participant F as 狀態檔（一個 root 對話一份）
  A->>H: PreToolUse
  H->>F: 拿鎖、讀
  H-->>A: 擋一次／放行
  H->>F: 寫回、放鎖
  A->>H: PostToolUse（帶工具結果）
  H->>F: 拿鎖、讀、把要說的話放進 outbox、寫回
  H-->>A: 空的回答
  A->>H: PreInvocation（下一次呼叫模型前）
  H->>F: 拿鎖、讀、拿走自己對話的 outbox
  H-->>A: 注入那些話
  H->>F: 寫回、放鎖
```

這張圖是手畫的，不是程式從模型畫出來的；比照同一區的 `codex-lint-state`，這份沒有做狀態圖的 view。

## 規則

| 規則 | 白話 | 出處 | 結果 |
|---|---|---|---|
| A1 | 不能發生：一支 hook 寫回的狀態把另一支剛寫的蓋掉 | `codex-lint-state` 的 C1 | 守住（範圍內）；回收卡住時被打破，P1 |
| A2 | 不能發生：同一段話送給模型超過一次——除了每有一支 hook 回答後沒寫成，多送一次 | C2 | 守住；不加例外的版本被打破（界線是緊的） |
| A3 | 終究會發生：欠模型的話在下一則使用者訊息前送到，跑完之後沒有話卡在沒人會讀的地方 | C3 | 守住；hook 逾時還活著又沒有時限時被打破，P3 |
| A4 | 不能發生：check 等級的動作沒被擋過就放行 | C4 | hook 被殺時被打破——死掉的 hook 一律放行，這是設計 |
| A5 | 不能發生：hook 自己出錯（等不到鎖）卻擋下使用者的動作 | C5 | 守住；寫回失敗那條路在模型外，P4 |
| A6 | 不能發生：死掉的 hook 留下的鎖讓別的 hook 白等到放棄 | C6 | 守住 |
| O1 | 終究會發生：工具之後的話，在同一個對話下一次呼叫模型前送到 | 骨架的說明檔（已歸檔）的後置條件 | 寫進狀態檔的：守住。回答了但還沒寫的：先回答再寫時被打破，P2；先寫再回答時守住 |
| O2 | 不能發生：主對話的話進了子代理，或反過來 | 同上 | 守住 |
| O3 | 不能發生：PostToolUse 的回答改寫工具的結果 | 同上 | 守住（型別擋住：`encode('PostToolUse', { overwriteResult })` 編譯不過） |
| T1 | 不能發生：Stop 留住的次數超過上限——除了每有一支 Stop 的 hook 回答後沒寫成，多留一次；Stop 之後的續跑不算新的一輪 | `engine/timing.ts` 的 `STOP_HOLDS`、同上 | 守住；不加例外的版本被打破，P5 |
| T2 | 不能發生：使用者送了新訊息卻沒被認成新的一輪，文字一樣也算 | 同上 | 守住 |
| E1 | 不能發生：子代理結束之後，狀態檔裡還留著它沒結束的呼叫或沒送出的話 | `.claude/draft/agy-lint-closeout.md` 後置條件 1、2（已歸檔時見 8.69.1 的 CHANGELOG） | 守住（沒有 hook 被殺、沒有等不到鎖時）；結束時不清的版本被打破——這就是 8.69.0 的行為。子代理的 Stop 被殺或等不到鎖時，它那一格會留到主對話真正閒下來才清，這段不在 E1 裡 |

## 兩種讀法

| | 讀法 A | 讀法 B | 交出去的 |
|---|---|---|---|
| D1：PostToolUse 的 hook 在寫檔前死掉，那段話能不能掉 | 可以掉：照原本「先回答再寫」，O1 對已回答的話被打破（`tools-A-o1a`） | 不能掉：改成「先寫再回答」，守住（`tools-B`、`subs-B`、`all-quiet-B`，加卡住與殺兩支也守住） | B。PostToolUse 的回答本來就是空的，先寫沒有代價。跑檢查途中就被殺的那一段兩種讀法都救不了（P2） |
| D2：子代理被取消時 outbox 還有話 | 丟掉：全部規則守住（`subs-cancel`） | 轉給主對話：直接違反 O2 | A。那些話留在狀態檔沒人讀，實作要在主對話的 Stop 清掉已結束子代理的 outbox |

## 前提

| 前提 | 怎麼定的 | 備註 |
|---|---|---|
| 主對話真正閒下來（`fullyIdle: true` 的 Stop）時，子代理不會再有事件 | 實測（兩次實跑）；agy 文件沒有保證 | `SubOutlives`。不成立時 O1 被打破，見維護紀錄 |
| 同一次模型回覆的工具呼叫在 transcript 是同一步；`PreToolUse` 觸發時那一步已經寫進去 | 實測 | 兩次 `agy -p` |
| `PostToolUse` 帶工具結果，一次呼叫只來一次 | 實測 | |
| Stop 回 continue 之後不多一個 `USER_INPUT` 步，`invocationNum` 接著數 | 實測 | |
| `PreInvocation` 注入的話進得了模型；`PreToolUse` 的 deny 擋得住 | 實測 | |
| 匯入的 plugin 會載入根目錄的 `hooks.json` | 實測 | |
| payload 帶 `rootConversationId` | 實測 | 文件沒寫 |
| 鎖的行為：硬連結搶鎖、死掉或停跳 150 秒可回收、回收檔 10 秒可清 | 讀出 | `process/store.ts` |
| 寫檔一定成功 | 假設 | 不成立時見 P4 |
| agy 逾時之後會不會殺掉 hook | 假設 | 兩種都驗了：會殺是 `Kill`，不殺是 `LateOut` |
| 回收的程式不會卡在「看」和「刪」之間超過 10 秒 | 假設 | 不成立時見 P1 |
| 取消的子代理不再有下一次模型呼叫 | 假設 | D2 |
| 第一次 `PreInvocation` 觸發時 `USER_INPUT` 已經在 transcript 裡 | 假設 | 還沒寫進去的話新的一輪晚一步才認出 |

## 帳本

| 問題 | 最便宜的證據 | 結果 |
|---|---|---|
| Q1 持鎖順序搬到 agy 的事件上，C1–C6 還在嗎 | TLC，`tools`、`turns`、`subs` | 範圍內守住，例外寫在規則表 |
| Q2 outbox 會不會掉話、送錯對話 | TLC，`tools-B`、`subs`、`subs-shared-outbox`、`tools-drop-notes` | 先寫再回答之後守住 |
| Q3 Stop 續跑會不會被當成新的一輪 | TLC，`turns`、`turns-by-continue`、`turns-by-invnum` | 用 `USER_INPUT` 步號認新的一輪時守住；用 `invocationNum` 或用續跑認都被打破 |
| Q4 同一次回覆的兩個相同動作，第二個借得到放行嗎 | TLC，`tools`（呼叫 1、2 同一步） | 借不到，兩個都被擋 |
| Q5 PostToolUse 改得了工具結果嗎 | tsc，一行反例 | 編譯不過 |
| Q6 模型把問題翻對了嗎 | 第二份獨立推導 | 翻漏了兩處（回收不是一步、回答可能沒人收），已補進模型；另一處在模型外（P4） |
| Q7 每條規則的檢查會說不嗎 | 每條一個弄壞的變體 | 見下表 |
| Q8 整段情境加上殺程式一起窮舉 | — | 沒跑：超過預算（跑了十七分鐘沒結束）。切成三段各自窮舉；段與段之間只靠狀態檔相連，不殺程式時整段一起跑過 |

## 檢查會說不

| 規則 | 弄壞的方式 | 設定 | 結果 |
|---|---|---|---|
| A1 | 不拿鎖／失鎖還照寫／回收可以卡住 | `tools-no-lock`、`tools-stall-noguard`、`tools-reap-stall` | 被打破 |
| A2 | 拿掉「每死一支多送一次」 | `tools-a2-tight` | 被打破 |
| A3 | 主事件先寫再回答／逾時還活著又沒時限 | `turns-write-first`、`turns-late-nodeadline` | 被打破 |
| A4 | 殺掉 PreToolUse | `tools-a4-kill` | 被打破 |
| A5 | 等不到鎖就 deny | `tools-giveup-deny` | 被打破 |
| A6 | 不回收死掉的鎖 | `tools-no-reclaim` | 被打破 |
| O1 | 把話丟掉／先回答再寫／逾時還活著 | `tools-drop-notes`、`tools-A-o1a`、`all-late-nodeadline` | 被打破 |
| O2 | 兩個對話共用一格 outbox | `subs-shared-outbox` | 被打破 |
| O3 | 回 `overwriteResult` | tsc | 編譯不過 |
| T1 | 續跑當成新的一輪／拿掉例外 | `turns-by-continue`、`turns-t1-tight` | 被打破 |
| T2 | 只在 `invocationNum` 是 0 時認新的一輪 | `turns-by-invnum` | 被打破 |
| E1 | 子代理結束時不清它那一格 | `subs-end-keeps` | 被打破 |
| O1 | 主對話已經閒下來，子代理卻還會再呼叫模型 | `all-sub-outlives` | 被打破——清掉的是還活著的子代理的話。設計值假設不會這樣，見「前提」 |

## 範圍

- 情境切成三段各自窮舉：工具段（三次工具呼叫，前兩次同一步）、子代理段（一次主對話呼叫加子代理的三個事件）、回合段（兩次 Stop、一次續跑、一則新的使用者訊息）。
- 每段最多殺兩支、一次持鎖者卡住、一次回答沒人收。
- 模型外：引擎內部怎麼決定擋或放（只取「擋一次」的骨架）、transcript 被 agy 改寫或縮短、寫檔失敗、壓縮、多個 root 對話之間。
- 規則只對模型裡有的東西守住；骨架填進實作之後要 `--maintain`，照真的程式重畫。

## 跟交出去的東西不同的常數

留住上限模型用 1，程式是 3（`STOP_HOLDS`）。規則是「不超過上限加例外」，換成 3 只多出相同的步驟。

## 路徑

- [P1](paths/P1.md) 回收卡住刪掉新鎖（A1）——Codex 現有程式也有
- [P2](paths/P2.md) PostToolUse 回答後被殺掉話（O1）——骨架已改
- [P3](paths/P3.md) 逾時還活著的 hook 把話標成送過（A3、O1）——骨架已補時限
- [P4](paths/P4.md) 寫回失敗被吞掉（A2、A5）——模型外、未實跑
- [P5](paths/P5.md) Stop 回答後被殺多留一次（T1）——界線，改不掉

## 第二份獨立推導

只拿主張、規則和原始碼，另一個模型從頭攻擊。跟這份對得上的：D1、D2 兩種讀法的判決、O2、O3、A6、T2、Stop 多留一次。它多找到的：P1（用真的 `store.ts` 實跑重現）、P3、P4。P1 和 P3 是這份模型把步驟併得太粗，已拆開重跑；P4 在模型外，照它給的步驟記下、沒有實跑。派出時和打開時的 `git status` 相同。它的 T1 字面反例（卡住超過 150 秒的 hook 醒來把舊狀態寫回）需要 hook 卡在確認持鎖和寫檔之間，跟 P1 同一類，沒有另外建模。補完模型之後沒有再請它看一次。

## 可能過期的假說

`.claude/hypothesis/codex-lint-state/`：P1、P3、P4 走的都是它涵蓋的 `process/store.ts`、`process/turn.ts`（當時還在 `codex/store.ts`、`codex/main.ts`），而它的模型把回收當成一步、假設寫檔成功、沒有逾時還活著的 hook。它的結論在它寫明的範圍內不變，但這三條路它沒有看到。

## 維護紀錄

- **2026-12-18 `--maintain`（8.69.1 工作樹）**：這份原本描述骨架，這次照實作重對，並加上對話結束。
  - 改之前沒有再照原樣跑一次：上一次完整跑是設計期（全部符合預期），之後模型沒有動過。
  - 照實作重對的結果：拿鎖→讀→跑引擎→回答→寫回→放鎖的順序和骨架相同（`process/turn.ts` 的 `underLock`）；PostToolUse 先寫再答（`writeFirst`）；outbox 以對話分格，現在是每個對話那一格的 `outbox`（`agy/main.ts` 的 `PerConversation`）；新的一輪由 transcript 的 `USER_INPUT` 步決定（`follow`）。這些和模型一致，沒有改。
  - 期限：`Turn.deadlineMs` 換成 `Turn.listening`，由 `process/listen.ts` 從 `plugins/baransu/hooks.json` 登記的逾時算出（120 秒的事件是 100 秒）。模型的 `Deadline`、`LateOut` 描述的就是「過了期限不回答也不寫」，沒有改。
  - 模型要改的地方（新的動作）：子代理的 Stop 把它那一格整個拿掉、還沒結束的呼叫交還引擎（`endSubagent` → `process/conversations.ts` 的 `end`）；主對話 `fullyIdle` 為真的 Stop 對其餘每個對話做同一件事。模型加了事件 `sstop`、`SubGone`，主對話的兩個 Stop 也套 `SubGone`，規則加 E1。
  - 新的前提（`SubOutlives`，設計值 FALSE）：主對話真正閒下來時，子代理不會再有事件。兩次實跑如此（每個子代理的 Stop 都早於主對話 `fullyIdle: true` 的 Stop），agy 的文件沒有保證。設成 TRUE 時 O1 被打破（`all-sub-outlives`）：主對話清掉了還活著的子代理的話。所以這個前提是結論的一部分；agy 哪天不這樣了，要改成只在子代理自己的 Stop 清。
  - 模型外、只有實跑的：主對話在等子代理時 agy 送來的 `fullyIdle: false` 的 Stop 直接放行，不清、不算回合結束（`.claude/prove-it/replays/agy-lint/` 的 SUB-swept 旅程第 9 步）。信任判斷（`agy/ports.ts`）不在這個模型裡，由同一份重播的 RN-1、RN-1-parent 涵蓋。
  - 檢查還會說不：`subs-end-keeps`（結束時不清）打破 E1，其餘弄壞的版本各自打破自己的規則。
  - 沒有改的：P1、P4 在共用的 `process/store.ts`、`process/turn.ts` 裡，照舊。引擎狀態裡 `steps` 每個子代理一格仍然留著（引擎不在這次範圍）。
