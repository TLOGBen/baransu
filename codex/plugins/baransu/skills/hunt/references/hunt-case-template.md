---
hunt_id: HUNT-YYYY-NNN
target: 一句話描述狩獵目標
status: scoping  # scoping | confirmed | fixed | handoff — created with scoping when the hunt starts; update as it progresses
created: YYYY-MM-DD
scope:
  files:
    - path: ""
      methods: []
  components: []  # for non-file targets (DB table, API endpoint, service)
diagnostic_logs:
  tag: "🎯HUNT-YYYY-NNN"
  status: active  # active | pending_removal | removed
  removed_in_commit: ""
root_cause: ""
fix: ""
---

# HUNT-YYYY-NNN — [目標描述]

## 他靠什麼成立

- 這東西對他來說是什麼：
- 它該做到什麼：
- 依據（他的話、畫面、業務文件）：
- 他是對的嗎：還不知道 | 對，系統弄壞了 | 本來就不成立

## 症狀

- `observed symptom`: [完整錯誤訊息或重現步驟] → `causal-chain mapping`: pending | [因果鏈位置] | separate incident: [id / independent evidence citation / next action]
- Add one row for every reported or visible symptom. `status: confirmed` is forbidden until every row has a causal-chain mapping or an independently evidenced separate incident; a label without the citation remains `pending`.

## 修之前

### 呼叫鏈分析
- 直接呼叫者：
- 業務場景數：
- 高風險點：

### 測試矩陣
| 維度 | 值 | 必須覆蓋 |
|------|---|---------|
|  |  |  |

測試矩陣注意：unchanged 場景、multi-X 場景最容易漏。

## 調查記錄

### 推測 1
- 推測：
- 來源（假說的反例路徑，沒有就寫「無」）：
- 工具（帶 `🎯HUNT-YYYY-NNN` tag）：
- Probe label / yes-no question:
- Allowed field names: [exact minimal fields for this probe; the tested systemd reporter example uses `timestamp`, `target`, `probe`, `event`, `result`]
- Redacted evidence only: values are redacted before this file; no complete object, payload, credential, token, cookie, PII, or private path:
- 結果：
- 保留或丟棄：

## 根因分析

[用白話串起整體事件：當時在做什麼 → 哪個 event / condition 觸發 → 具體根因 → 如何一路傳成使用者看到的症狀 → 造成什麼影響]

## 修復

[已修復：改了什麼、在哪裡、對應哪個 commit，以及接下來如何驗證或觀察；未修復：具體的下一個調查方向，以及需要的工具或權限]

## 同樣的錯還出現在哪裡

Pattern signature：`[grep 的 pattern]`

每一個 grep match 一行，格式：

```
<file:line> — fix ｜ leave: <一句理由> ｜ unsure: <問題>
```

- §1 `src/example.ts:42` — fix
- §2 `src/other.ts:17` — leave: 該路徑已有上游驗證
- §3 `src/third.ts:88` — unsure: 是否共用同一把 lock？（解決後改寫為 `unsure → fix` 或 `unsure → leave: <理由> after user reply <date>`）

不得默默跳過任何 match；狩獵中發現的無關 bug 列於此、但未經使用者同意不得在本次修復。

## 迴歸驗證

- 原 bug：✅ / ❌
- 測試矩陣：N/N 通過
- 迴歸守護：[test file:line ｜ 或 無（理由）]

## Commit 訊息

[改了程式才有：決定、原因、改了、沒選、沒動、確認到哪]

## 診斷工具清理

- Tag：`🎯HUNT-YYYY-NNN`
- 狀態：active → pending_removal → removed
- 清除 commit：

---

## 🎯HUNT-id Tag 格式參考

在 log 行、assertion 或 test probe 裡帶 tag，便於一次找到並清除所有診斷工具：

```
# 格式（語言無關）：
# 🎯HUNT-YYYY-NNN [位置描述] key=value key2=value2

# 找到全部診斷工具：
grep -rn "🎯HUNT-YYYY-NNN" src/

# 清除後確認 build 通過：
<project build command>
```
