# 安裝

[← 回文件索引](README.md)

## Claude Code

```
/plugin marketplace add https://github.com/TLOGBen/baransu.git
/plugin install baransu@baransu
```

安裝後以 `/baransu:<name>` 呼叫，例如 `/baransu:think`。多數 skill 也會自己打開，照平常的話說就好（各家族頁有例句）。

## Codex CLI（衍生變體）

```
codex plugin marketplace add https://github.com/TLOGBen/baransu.git
codex plugin add baransu@baransu
```

Codex 版放在 `codex/` 子樹，與 Claude 版並列手動維護。Codex 以 `$baransu:<name>` 提及 skill，例如 `$baransu:think`。

Codex 0.176 起，預設只給模型看 skill 的名字，不給說明，所以照平常的話說時，它只能從名字猜該不該打開。要讓它也看到說明，在 `~/.codex/config.toml` 的 `[features]` 底下加一行 `omit_skill_descriptions = false`；不加也能照樣用 `$baransu:<name>` 叫。

兩邊的 marketplace 檔：

| 平台 | marketplace | plugin 來源 |
|---|---|---|
| Claude Code | `.claude-plugin/marketplace.json` | `plugins/baransu/` |
| Codex | `.agents/plugins/marketplace.json` | `codex/plugins/baransu/` |

## 安裝後會生效的東西

- **26 個 skill**：見 [文件索引](README.md#skill-參考)。
- **bundled agents**：review 的 reviewer 與 verifier、health inspector、evolve 的 diagnostician 與 judge，由對應 skill 派遣，不需要手動呼叫。
- Claude Code 上沒有 lifecycle hook（8.0.0 起）：lint 由 `hooks/hooks.json` 登記的 mod 執行。
- Antigravity（agy）：plugin 根目錄的 `hooks.json` 登記五個事件，都跑 `agy/lint.mjs`。`agy plugin import claude` 匯入後生效；之後每次升版要再匯入一次。`run` 類的檢查只在 agy 自己信任清單（`~/.gemini/antigravity-cli/settings.json` 的 `trustedWorkspaces`）列出的那個資料夾執行，清單列的是上層資料夾不算。
- Codex：`codex/plugins/baransu/hooks/hooks.json` 登記的事件都跑 `hooks/lint.mjs`。Codex 只執行核准過的 hook：裝好後執行一次 `codex`，在「Hooks need review」選「Trust all and continue」。

## 更新

plugin 有快取：只有版本號變了，使用者才會拿到新內容。每次發佈都會升版，對照 [CHANGELOG](../CHANGELOG.md)。

Codex 上每次更新都要重新核准一次。核准記的是整個外掛資料夾的內容，更新之後內容不一樣，核准就失效，重新核准之前 lint 不會跑。Codex 啟動時可能自己更新外掛，所以沒有手動更新也會遇到。更新並核准：

```
codex plugin marketplace upgrade baransu
codex
```

第二個指令會先問「Hooks need review」，選「Trust all and continue」。`codex exec` 和 `codex review` 不會問：沒核准時照樣往下做，前者最多印幾行 `hook: … Failed`，不寫原因，後者什麼都不印。

`env` 這組預設檢查裡的 `codex-hooks`，會在 agent 執行這兩個指令之後，問 Codex 認不認得這些 hook、有沒有被關掉、核准還有沒有效，有問題就說出原因。

自己要查，在用了這組的專案執行 `python .claude/lint/scripts/codex-hooks.py`。核准有效時，它再多做一步：請 Codex 開一個連不到模型的對話，看開場的 hook（SessionStart 和 UserPromptSubmit）有沒有跑完。沒有輸出，就是 hook 都開著、核准有效，開場也跑完沒出錯。不管哪一種查法，都會啟動一次 Codex，跟平常啟動一樣可能順便更新外掛。

## 本機開發安裝

從本機 clone 安裝（路徑換成你的 clone 位置）：

```
/plugin marketplace add /path/to/baransu
/plugin install baransu@baransu
/plugin validate
```

開發流程見 [AGENTS.md](../AGENTS.md)。
