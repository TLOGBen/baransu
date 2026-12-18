# 模型的每一塊對到哪裡

來源是實作（8.69.1）的檔與符號，加上 agy 1.6.0 的實測。

| 模型裡的東西 | 來源 |
|---|---|
| `Acquire`、`ReapTake`、`ReapDo`、`ReapDrop`、`ReapBreak`、`Stall`、`GiveUp`、`Release` | `plugins/baransu/hooks/adapters/process/store.ts` 的 `SessionFile`（硬連結鎖、心跳、回收）；`process/turn.ts` 的 `underLock` |
| `Skip(e)`（不再是鎖的主人就只答放行、不寫） | `process/turn.ts` 的 `underLock` 寫回前的 `owns()` 檢查 |
| `Read` → `Out` → `Write` 的順序，`OrderOf` | `process/turn.ts` 的 `Turn.writeFirst`；`agy/main.ts` 的 `main` 只在 `PostToolUse` 設成 true |
| `Pres` 的擋一次（`held`、`release`、`pend`） | `plugins/baransu/hooks/engine/engine.ts` 的 `toolBefore`（check／retry 擋一次）；`.claude/hypothesis/codex-lint-state/model/CodexHooks.tla` 同一段 |
| `Resp(c)`：呼叫 1、2 同一步，呼叫 3 下一步 | 實測：同一次模型回覆的工具呼叫在同一個 `PLANNER_RESPONSE` 步；`agy/main.ts` 的 `follow` |
| `Posts` 把話放進 `outbox["m"]`、回答是空的 | `agy/wire.ts` 的 `Replies['PostToolUse'] = Empty`；`agy/main.ts` 的 `PerConversation.outbox` |
| `Invs` 把自己那個對話的 `outbox` 交出去 | `agy/wire.ts` 的 `inject`；實測：`PreInvocation` 的 `injectSteps` 進得了模型 |
| `outbox` 以對話分格，`ConvOf`、`Home` | `agy/main.ts` 的 `Saved.conversations`，鍵是 `conversationId`，每格有自己的 `outbox`；狀態檔的鍵是 `rootConversationId ?? conversationId` |
| `Turned`（新的一輪）、`userTurn` | `agy/main.ts` 的 `WholeSession.userStep`、`promptedStep`、`follow`；實測：新的使用者訊息在 transcript 多一個 `USER_INPUT` 步，Stop 續跑不會 |
| `inv3` 只在 `stop1` 回留住之後發生 | 實測：`Stop` 回 `{decision:"continue"}` 之後宿主再跑一次模型，`invocationNum` 接著數 |
| `Stops` 的留住上限 `HoldLimit` | `plugins/baransu/hooks/engine/timing.ts` 的 `STOP_HOLDS`；`engine.ts` 的 `stopping`。模型用 1，程式是 3（見 README「跟交出去的東西不同的常數」） |
| `Kill`、死掉的 hook 當成放行 | 實測與 agy 文件：hook 沒有合法輸出就放行；`agy/main.ts` 最後一行的 `catch` 印 `{}` |
| `ReapCheck`、`ReapDel`、放寬的 `ReapBreak`（回收拆成看和刪，中間可以卡住） | `process/store.ts` 的 `#reap`：判定失效和 `tryUnlink` 是兩步，回收檔超過 `MAX_REAP_MS` 可被別人清掉 |
| `own`、`SkipW`（確認持鎖和寫檔不是同一步） | `process/turn.ts` 的 `underLock` 裡兩次 `owns()` |
| `LateOut`、`Deadline` | `process/turn.ts` 的 `Turn.listening`、`process/listen.ts` 的 `stillListening`；agy 文件：逾時就放行，沒說會不會殺掉程式 |
| `SubCancel`（子代理不再有下一次模型呼叫） | 假設：agy 取消子代理時不再觸發它的 `PreInvocation`（沒有實測，README 前提表） |
| `sstop`、`SubGone`、主對話兩個 Stop 的 `SubGone` | `agy/main.ts` 的 `on.Stop`、`endSubagent`；`process/conversations.ts` 的 `end`、`settle` |
| `SubOutlives`（主對話閒下來之後子代理還有沒有事件） | 實測：兩次實跑裡子代理的 Stop 都早於主對話 `fullyIdle: true` 的 Stop；agy 文件沒有保證，設計值是假設 |
| `E1` 的 `SubLeftDef` | `agy/main.ts` 的 `Saved.conversations`：對話結束後沒有它的鍵 |

模型裡沒有來源的條件：沒有。`EndClears` 的非設計值也是故意弄壞的變體。`Part`、`TurnBy`、`SharedOutbox`、`DropNotes`、`GiveUpDeny`、`LockOn`、`Reclaim`、`WriteGuard`、`MainOrder` 的非設計值是故意弄壞的變體，用來證明裁判會說不。
