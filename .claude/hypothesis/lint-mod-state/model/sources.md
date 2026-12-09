# 模型各部分的出處

| 模型檔 | 定義 | 出處 |
|---|---|---|
| `LintMod.tla` | `M` | The lint mod's cross-event state, one action per hook step. Since 8.40 the state is the Memory of plugins/baransu/hooks/engine/engine.ts and each hook step is one engine method (one to one); up to 8.39 it was S in plugins/baransu/hooks/lint.ts (git show 58de798a:plugins/baransu/hooks/lint.ts). Below, "S.x" names a field of that state. Three versions of the source: Fix = FALSE              the source before the first fix (8.37.0 as first committed), Fix = TRUE, Now = FALSE  the source at 0917b911 (the first and second rounds of fixes), Fix = TRUE, Now = TRUE   the source now (the fixes from the review of 0917b911). Break plants one bug per rule in the newest version, to show the judge can say no. A main-loop Edit/Write/Bash call is two steps, MainBegin and MainEnd, because the source awaits between taking what is owed and running the tool; two calls may overlap. |
| `LintMod.tla` | `codeVars` | engine.ts, a set here (two deliveries at one step are one entry for the checks) |
| `LintMod.tla` | `Init` | lint.ts freshState: spoke: true |
| `LintMod.tla` | `UserPrompt` | lint.ts prompt.submit, a message the user typed. The first source skipped slash commands; 0917b911 took what is |
| `LintMod.tla` | `TurnStart` | lint.ts turn.start (main loop). The fixes also end this turn's preview approvals (reading D1-B). |
| `LintMod.tla` | `MainStep` | lint.ts turn.step (main loop): a new model response begins. |
| `LintMod.tla` | `SubText` | lint.ts session.append with e.agentId: ignored. |
| `LintMod.tla` | `MainRead` | lint.ts tool.call, main loop, a tool that is not Edit/Write/Bash (Read, a plan update, ...). |
| `LintMod.tla` | `MainBegin` | lint.ts tool.call, main loop, Edit/Write/Bash, first part. The fixes take the pending restates at once (the first |
| `LintMod.tla` | `SubAct` | the result or the refusal, so a call that ran and failed delivers neither (engine.ts callAfterTake: redo[], |
| `LintMod.tla` | `SubAct` | lint.ts tool.call with e.agentId, Edit/Write/Bash. The first source dropped a pending restate here. |
| `LintMod.tla` | `TurnComplete` | lint.ts turn.complete (main loop). The fixes also clear a report owed from before when this turn reported. |
| `LintMod.tla` | `Ship` | lint.ts sessionRecord, read when skill.prompt for ship runs. Since 8.58.0 (1198be2c) the closing skill is /wrap: translate.ts DONE_SKILLS maps wrap and baransu:wrap, engine.ts skillPrompt tests e.skill === 'wrap', moments.ts sessionRecord is unchanged. The action keeps the name Ship. |
| `LintMod.tla` | `Stop` | classic.Stop (8.43, engine.ts stopping): the main loop wants to end its turn. err: an error check on its last words |
