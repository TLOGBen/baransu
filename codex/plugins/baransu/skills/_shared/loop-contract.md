# loop-contract — whose call it is, and what waits

> **Self-declaration**: this is a baransu plugin-level convention, **not an official standard**（本慣例非官方標準）.

## Contents

- Scope
- 1. Automation field vocabulary
- 2. PAUSE semantics
- 3. Three hard stops — responsibility boundary

## Scope

Every run of a baransu skill, whoever is there: typed in a chat, driven by `/loop`, cron or a Workflow, or hosted as a subagent. Look first at which of two things the person is doing.

- **They handed over the ship.** They have gone ashore and read the log when they have time. Lying still until they are back stops everything on board; a wrong stretch that can be sailed back costs that stretch. So the skill settles how to do it, says which way it took, and sails on, and only the steps §2 holds wait.
- **They came to look at the sea together** — `$baransu:think`, `$baransu:teach-me`, settling a word in `$baransu:domain-modeling`. They stand on the lighthouse, see the ring its light reaches, and asked the skill up to see further. A skill that sails out alone, looks at everything and reports from the harbour leaves them with the old ring, however good its report. So what it sees, they see, and the next ring grows from what they say to it; where to go, and why, is theirs, and §2's defaults have nothing to say about it. When a driver runs it and nobody can answer, it shows the same view, reports the open question as `needs input`, and answers it for nobody.

---

## 1. Automation field vocabulary

Every skill's Outcome Contract carries `- **Automation**: ultracode={value}, loop={value}`. `scripts/verify-skills.py` checks that the field is there.

`ultracode=` — how the skill's internal fan-out relates to a Workflow-capable (ultracode) session:

- **overlap** — own multi-agent dispatch rides Workflow primitives (ships `references/orchestration-interface.md`).
- **assist** — no adapter; specific stages may be accelerated by Workflow fan-out.
- **neutral** — orthogonal; no special handling exists or is needed.

`loop=` — what a driver gets from running the skill again and again:

- **drivable** — safe to re-invoke under §3's obligations.
- **assisted** — the same, and some of its decisions are the person's: each run takes §2's defaults and says which.
- **not-drivable** — it answers one person's question or serves one piece of work; a loop has nothing to repeat.

## 2. PAUSE semantics

A PAUSE is a point where work the person handed over meets a decision that is theirs. The step where it comes up says what the run does there, and no list repeats it; this section says which decisions wait, and what a run does where the step says nothing. There are two classes.

- **Input PAUSE** — a preference, a confirmation, which of two readings they meant. A wrong pick loses only the work that rested on it. Take the step's default, or, where it names none, the answer you would recommend, and start with the work that holds whichever way the answer goes. Say it where you take it and again in the closing report: 「此處採預設：{選了什麼}」, what else it could have been, and how to change it. A guess about what the person meant is called a guess, never reported as their words.
- **Authorization PAUSE** — a step that cannot be undone, sends something out (a push, a message, a deploy), spends money, touches what is someone else's, loosens a check (whether making a wrong one exact is loosening is `$baransu:left-shift`'s to judge), or writes a permission or a preference into the person's own instruction files (a fact, or a way round a pit, goes in under `$baransu:left-shift`). No default satisfies it, and neither does `--auto`, a driver's flag, or having nobody to ask: "cannot ask" is not "may assume". Hold that one step, finish everything that does not rest on it, and report it as `needs input`: what the step does, your pick, and its risk. Only the person's own words that name the step authorize it — said in this conversation, or written up front into the driving context (the loop or cron prompt, an approved plan) as a **standing authorization**. The standing kind counts only where the skill's own step says it does, with every precondition named there met, and is recorded in the run's audit trail.

The person's word comes before the default: someone who asks to be asked first is asked first. An answer that arrives later replaces the pick, and only what rested on it is redone. Reaching the end of what was asked is not a PAUSE. Neither class limits a skill's own fan-out to subagents.

---

## 3. Three hard stops — responsibility boundary

Loop control belongs to the driver; reentrancy and reporting belong to the skill. Three driver-owned hard stops, explicitly:

| # | Hard stop | Owner | Mechanism |
|---|-----------|-------|-----------|
| 1 | Iteration cap | Driver | `/loop` / Workflow script counts rounds |
| 2 | No-progress detection | Driver | Workflow script compares consecutive outputs |
| 3 | Budget cap | Driver (harness) | harness budget mechanism |

What a skill owes a driver (all mandatory):

1. **Re-entrant** — re-invocation must resume or redo safely; repetition never corrupts state.
2. **State on disk** — persist working artifacts under `.codex/<skill>/` so the driver and the next invocation can observe progress.
3. **Explicit no-progress reporting** — when the skill detects it cannot advance, report `no progress: {reason}` instead of silently retrying.
4. **Machine-checkable outcome signal** — every loop-driven run's final message must end with the single line `LOOP_OUTCOME: ok | blocked | no progress: {reason}`. Drivers grep this line for go/no-go instead of trusting the process exit code (a mid-run kill can still return rc=0 — documented false green, 2026-06-29). `blocked` means a step is held as §2's `needs input`; `no progress` carries the same reason as obligation 3 — one literal, space form, in both the in-report phrase and this terminal token. No line means the run did not complete.
