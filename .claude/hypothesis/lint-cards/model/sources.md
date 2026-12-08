# 模型各部分的出處

| 模型檔 | 定義 | 出處 |
|---|---|---|
| `CardRender.tla` | `Outcomes` | The transcript's rows and lint's cards, one action per step the platform or lint takes. Sources: plugins/baransu/hooks/adapters/claude-code/view/hooks.ts (ui.render hooks), view/card.ts (drawCard), engine/engine.ts (keepCard and its trim, cardFor, cleared, callAfterTake: the card is kept before the tool.call hook returns, lines 371 and 513-518); the platform from claude-code.d.ts (ToolUse / ToolResult / ToolGroup) and what HUNT-2026-002 measured (a folded group's rows draw through ToolUse, no ToolResult). Variant: "old"      the source now: the card only on ToolResult (a standalone row); "new"      the change: the card on ToolUse, a held call's error text emptied, a carded group unfolds; "nogroup"  "new" without the ToolGroup hook; "noempty"  "new" without emptying a standalone held call's ToolResult; "double"   "new" that also draws the card on ToolResult. KeepFirst: the card is kept before the platform draws the finished row (the source); FALSE lets the draw come first and the keep a step later. |
| `CardRender.tla` | `KeepOne` | keepCard: keep c's card; past Cap cards the oldest goes (engine.ts keepCard). |
| `CardRender.tla` | `Clear` | /clear: the transcript starts over and lint's state with it (engine.ts cleared). |
