---
name: why
description: "When someone asks why a piece of code, a number or a design is the way it is, open this before you start looking, and find the reason in the commits and discussions instead of guessing."
compatibility: Designed for Claude Code; ported to Codex.
metadata:
  version: 0.1.0-codex
---

# why — the reasons behind the shape

If the question can be read more than one way, say in one line how you read it and go on; the user can redirect.

Answer from the record, not the code: read the commits and PR discussions that introduced the target and each later change, and other sources — plans under `.codex/` and `.claude/`, ADRs, memory, session transcripts, connected docs — if that trail is thin. Cite what the authors wrote, mark your own inferences as inferences, and say what the record does not answer.

Answer in Traditional Chinese.

## Outcome Contract

- **Outcome**: A cited answer to one "why" question about the target.
- **Done when**: Every reason stated as the authors' carries a citation; every inference is marked as one; what the record does not answer is said.
- **Evidence**: The citations (commit hash, PR number, `file:line`, plan or transcript path, doc URL).
- **Output**: A Traditional Chinese answer in the conversation. No file is written.
- **Automation**: ultracode=neutral, loop=drivable（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）
