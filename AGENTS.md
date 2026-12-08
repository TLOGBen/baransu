# AGENTS.md

`baransu` is a Claude Code plugin (`plugins/baransu/`) with a hand-maintained Codex copy (`codex/plugins/baransu/`). Run `make ship-check` before finishing; `.claude/lint/` checks the mechanical rules at edit and commit time.

## Codex copy conventions

These are this repo's own choices, not platform rules. Look platform rules up with `$baransu:codex-skill-transfer`.

- Mirror every Claude-side change into the Codex copy in the same change, file for file. Shared files stay in `skills/_shared/`; never copy them into a skill or make a skill self-contained for Codex.
- A skill's own working folder `.claude/<skill>/` becomes `.codex/<skill>/`. A path the skill works on (`~/.claude/projects/*/memory/`, `.claude/settings.local.json`) stays as it is. `CLAUDE.md` meaning the agent's instruction file becomes `AGENTS.md`; meaning Claude Code's own file, it stays.
- An agent `plugins/baransu/agents/<name>.md` maps to `codex/plugins/baransu/.codex-agents/<name>.toml` (`name`, `description`, `developer_instructions`). A skill that dispatches it says in one sentence: open a subagent that cannot see this conversation, and have it read that file's `developer_instructions` first.
- `when_to_use` folds into `description` with every trigger word kept: Codex decides whether to call a skill from `description` alone.
- An input stop is one plain sentence: stop and wait for the user's answer, never answer for them. An authorization stop is always a hard stop.
- The Codex `lint/SKILL.md` section "What the hook does" describes Codex's actual behaviour and deliberately differs from the Claude one.
