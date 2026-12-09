# 模型各部分的出處

描述的版本：8.65.0（commit `04974997`）。

| 模型檔 | 定義 | 出處 |
|---|---|---|
| `CardRender.tla` | `Outcomes` | The transcript's rows and lint's cards, one action per step the platform or lint takes. Sources: plugins/baransu/hooks/adapters/claude-code/view/hooks.ts (the ui.render hooks of ToolUse, lines 7-18, and ToolResult, lines 20-25), view/card.ts (drawCard), engine/engine.ts (keepCard and its trim, lines 114-118; cardFor, line 378; cleared, line 254; a refused call's card is kept inside callBefore, lines 760-761, and a finished call's card at the end of callAfter, line 1034, both before toolCall returns to the tool.call hook, lines 305-307 and 704-720); the platform from claude-code.d.ts (ToolUse / ToolResult / ToolGroup) and what HUNT-2026-002 measured (a folded group's rows draw through ToolUse, no ToolResult). |
| `CardRender.tla` | `Variant` | "now": the source at 8.65.0: the card on ToolUse, a held call's error text emptied, no ToolGroup hook (removed in 8.46.0, commit b339cedd), so a group stays as the platform and the person set it. "old": the source before 8.40.1: the card only on ToolResult (a standalone row). "unfold": "now" plus the ToolGroup hook of 8.40.1 to 8.45.0 that opened a folded group holding a carded call. "noempty": "now" without emptying a standalone held call's ToolResult. "double": "now" that also draws the card on ToolResult. |
| `CardRender.tla` | `KeepFirst` | The card is kept before the platform draws the finished row (the source); FALSE lets the draw come first and the keep a step later. |
| `CardRender.tla` | `KeepOne`, `Oldest` | keepCard: keep c's card; past Cap cards the oldest kept goes. Oldest is by the order of keeping (Object.keys order of `cards`), so `seq` is given when the card is kept. |
| `CardRender.tla` | `Crowd` | A card kept under a key that is no modelled call's row takes a place in the same `cards` map and can push out the oldest call card: `typed:#<row>` for a typed command, the row's id taken from session.append (adapters/claude-code/hooks.ts, door `command`; `typed:<skill>` until the row is known; engine.ts lines 361-362 and `typedRow`, drawn by the UserMessage hook, view/hooks.ts lines 27-35, since 8.46.1, per row since 8.65.1), `<id>#answer` (line 545), `<id>#agent:<agent>` (line 499). |
| `CardRender.tla` | `Clear` | /clear: the transcript starts over and lint's state with it (engine.ts cleared, line 254). |
| `CardRules.tla` | `F` | Commit b339cedd (8.46.0): 「拿掉…收合組的強制展開」; README, 2026-11-04: 使用者定下「用途 > 顯示」, Q1 退役. |
| `CardRules.tla` | `Q1` | Retired as a rule at 8.46.0; kept as a reading that the run reports, never counts. |
