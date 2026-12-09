# 模型的每個定義對應設計的哪一節

出處都是 `../design.md` 的章節。

| 模型檔 | 定義 | 出處 |
|---|---|---|
| ColonyRules.tla | `status`、`gen`、`spent`、`queenUp` | 2.1 巢 |
| ColonyRules.tla | `rec`、`proc`、`ugen` | 2.2 蟲（紀錄上的死活和行程的死活分開） |
| ColonyRules.tla | `holds` | 2.5 佔用 |
| ColonyRules.tla | `cell` | 2.3 地圖格 |
| ColonyRules.tla | `claim`、`author`、`unsure`、`verdict`、`reviewer`、`decided` | 2.4 主張 |
| ColonyRules.tla | `prec` | 2.6 判例 |
| ColonyRules.tla | `actor` | 2.7 事件（最後一筆寫入是誰） |
| ColonyRules.tla | `changed` | 5 接手，第 2 步（引文對不上現在的檔案） |
| Colony.tla | `Init` | 1、2（新巢：第 1 代，全部未處理） |
| Colony.tla | `Fenced` | 3 開頭的三項檢查 |
| Colony.tla | `Free` | 3.1 條件 |
| Colony.tla | `RelCell`、`RelClaim`、`RelReviewer` | 2.3、2.4 持有者死亡時的退回 |
| Colony.tla | `TakeCell`、`TakeClaim`、`TakeDispute` | 3.1 `next` |
| Colony.tla | `File` | 3.2 `claim` |
| Colony.tla | `Conclude` | 3.3 `conclude` |
| Colony.tla | `Verdict` | 3.4 `verdict`，結果依 2.4 |
| Colony.tla | `Decide` | 3.5 `decide` |
| Colony.tla | `LastWords` | 3.6 `done` |
| Colony.tla | `Need`、`Affordable`、`Born`、`Hatch(u, c)` | 4.1 孵化（出生就指派那一樣東西） |
| Colony.tla | `HatchIdle` | 無；只在變體 `hatchAfterAchieve` 生效 |
| Colony.tla | `Calm`、`CalmFair`、`CalmSpec` | 4.1 的前提「蟲都正常、同時只有一個蜂后行程」：蟲不消失、蜂后不中斷、沒有接手 |
| Colony.tla | `Done` | 1 結局（達成或死亡之後不再有動作）；畫圖程式需要的結束步 |
| Colony.tla | `Reap` | 4.2 收屍 |
| Colony.tla | `Vanish` | 2.2（行程可能消失） |
| Colony.tla | `AllDone`、`Achieve` | 4.3 宣告達成 |
| Colony.tla | `Recheck`、`Achieve` 的 `changed = {}` | 4.3 宣告達成前的核對 |
| Colony.tla | `LastWords` 的 `calmLoose` 分支 | 4.2 輪次：做完手上那樣就可以走（輪次 1） |
| ColonyRules.tla | `R15`、`R6` 的例外 | 4.3（使用者 2026-12-09 同意） |
| Colony.tla | `Die` | 4.4 宣告死亡 |
| Colony.tla | `QueenCrash` | 5（蜂后是一個行程，可能中斷） |
| Colony.tla | `Takeover` | 5 接手 |
| Colony.tla | `FileChange` | 5 第 2 步的前提：檔案會在兩次核對之間改變 |
| Colony.tla | `Fair` | 4.1–4.4、5：蜂后只要在跑就會做這些事；見 README 的範圍 |
| MC.tla | `CasteDef`、`HarnessDef`、`CostDef` | 2.2 的表、6 基因檔 |

模型裡沒有出處的條件：

- `QueenCrash` 的 `gen < MaxGen`、`Takeover` 的 `gen < MaxGen`：模型為了有限而加的上限，意思是「接手的次數有限，最後一任蜂后不中斷」。
- `QueueEmpty` 和各個 `V("…")` 分支：只在弄壞的變體裡生效，用來證明檢查會說不。
- `ugen` 在蟲死亡時歸零：為了縮小狀態數；死掉的蟲的出生代數不影響任何規則。
- `File` 的「這一格還沒有主張」：設計 3.2 允許一格多筆主張，模型每格最多一筆。多筆主張不在窮舉範圍內。
- `Chart.tla` 的 `ChartView`、`ChartView2`：只給畫圖用，把看起來一樣的狀態合成一個；`check.py` 的檢查不用它。

設計裡有、模型裡沒有的：4.2 的寬限時間（模型只有一個蜂后，孵化和行程啟動是同一步）、2.6 判例的取代、2.7 事件的內容、6 基因檔、7 指示與表單。
