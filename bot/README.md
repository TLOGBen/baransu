# Baransu Bot 發布

2026-12-23，私人 Bot 還帶著 8.69.1 的 lint，Plugin 已到 8.77.0。現在只在這裡維護 ChatGPT 的入口、顯示資料和手動 lint 轉接。技能內容改在 Plugin，照原流程同步 Codex 版。

`make ship-check` 會從 Codex 版產生 `dist/baransu-bot.zip`，並解壓自測。這是保留現有圖示的更新包，只有一個公開給選單的技能入口。其他技能是按需讀取的指南，附上 Git 追蹤的 Markdown 參考文件。各技能的本機執行工具和自動 hooks 不隨包安裝。離線檢查只比對本機上次驗證的紀錄。

## 發布 Plugin 時

1. 有私人 Bot 更新授權時，用 Plugin Creator 的 update-plugin 流程查找自己擁有的 `baransu-bot`（顯示名稱 Baransu Bot，USER、PRIVATE）。讀取現有來源、完整分頁清單和 release ID。找不到或無法核對身分時保留更新包並說明原因，不建立另一個 Bot。
2. 比對現有 manifest、入口、腳本和參考檔。相同就略過。若雲端有獨立編輯，先合併。版本取自 Plugin，內容不同時必須比雲端新。只有被新版移除的舊產生檔才列入 `delete_paths`，保留圖示、分享範圍和其他檔案。
3. 用目前的 `expected_release_id` 和更新包絕對路徑呼叫 `update_plugin`。遇到版本衝突重新比對。一般測試和本機開發不發布。
4. 讀回核對版本、身分、權限、入口、各篇指南、共用原則和 lint，核對分頁清單中舊檔已移除。成功後才把 `version`、`release_id` 和建置輸出的 `sha256` 記為本機 `dist/bot-verified.json` 的三個字串欄位。回報雲端連結，另說明實際測過哪些執行環境。
