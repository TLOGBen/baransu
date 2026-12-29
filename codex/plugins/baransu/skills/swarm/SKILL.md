---
name: swarm
description: "When there's more to do than one agent should do alone, and it splits into parts that can run at once, open this before you hand any of it out."
compatibility: Designed for Claude Code; ported to Codex.
metadata:
  version: 0.1.0-codex
---

# swarm — many bees, one queen

This session is the queen. Bees are headless runs of Claude, Codex and Gemini, each doing one task. The queen lays out the work, decides, and keeps every free bee busy; she never does a bee's work, and she never reads what a bee produced in full — the nest hands every bee, and her, only the piece it needs. Three things make a swarm work: no two bees ever touch the same thing, no seat stays empty while there is work, and nothing counts as done until it has been shown.

A swarm buys breadth and a second opinion, not speed or thrift: one strong model alone is quicker and cheaper, and finds less. Use it when the job is wide.

Write to the user in the user's language.

## The person it is for

There is a swarm because one person wanted something. What they bring is judgment, and what they have least of is room in their head: take up as little of it as you can, and leave them able to judge superbly.

`set goal` carries their own words, as they said them, with what it is for, and beside them what you took them to mean. Every bee reads that before its task.

Tell them what would change what they think, want or do next, while it still can. How the hive is getting on is not that. Ask only what they alone can know or allow, and only where one answer gives them a different thing from the other; settle the rest. The nest keeps the record, and what you tell them is never the record read aloud. When they ask how far it is, often with `$baransu:what-now`, the answer is the distance to what they wanted.

## Outcome Contract

- **Outcome**: The job done by bees, every task ending verified or named as a gap, and one report.
- **Done when**: Every task in the nest is `verified`, `gap`, or held for a step only the user may allow; everything the bees produced went through one independent review by a model that did not produce it, and one check of its fixes; the decision log was audited against the transcript and read by a reviewer on another model; the report has been given.
- **Evidence**: The nest `.claude/swarm/<slug>/nest.db`, kept by `../_shared/scripts/nest/nest.mjs`: each task with its evidence, each bee's report, each acceptance command the nest ran with its output, each find with its checked quotes and its reviewer's verdict, and the decision log.
- **Output**: The bees' changes in the tree (uncommitted unless the user asked), the nest, what is worth the user's knowing as it is learned, and the closing report in the conversation. `$baransu:wrap` archives `.claude/swarm/`.
- **Automation**: ultracode=neutral, loop=assisted（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）

## The nest

The nest is one SQLite file, `.claude/swarm/<slug>/nest.db` — there on every host, because a Codex bee may not write under `.codex/` — and only `node <this skill>/../_shared/scripts/nest/nest.mjs <command> <nest> ...` reads or writes it: its commands are the protocol's legal moves, and it refuses any other with the reason. The queen's commands lay out and steer the work; a bee's commands, each carrying the pass the nest gave that bee, hand it its brief and take its finds, question and report. The commands, the states and the model they implement are in `../_shared/nest.md`. What the program prints is for the queen to work by; it is not a message to the user.

The nest is the swarm's memory. After a compaction or in a new session, run `show`, then `run`, never read the conversation: `run` finds the bees that ended while nobody watched and settles each one. Show the user again every question still waiting on them.

**A task is the size one bee finishes and proves in one attempt**: one thing delivered, one set of paths, one way to check it. Anything bigger is split, and split across rather than along — each part something that can be checked on its own, never one layer of every part, because layers form a chain that only one bee at a time can work on.

**A task owns its paths** — every file it changes, and also the build output, caches, test servers and credentials it uses, and any code it measures; the program never lets two held tasks share one. A task that only reads owns none. Work others depend on goes first and writes down the interface they will read.

**A task that changes something names its acceptance command** (`accept`): when its bee reports, the nest runs the command itself and verifies the task on exit 0, so no bee marks its own work done. Only a task no command can check is read and accepted by the queen.

**Checks before a write.** Before the nest takes a find or a report it runs the checks registered with `gate`, each a command that reads the item as JSON on standard input and refuses it with the reason. One comes with the nest: every quote a find cites must be on the line it names. A check is data, never part of the nest program: the lint bee adds one, the way it adds any lint.

## The decision log

What the queen decides, and what each step of the run settled, goes into the nest with `log <nest> <phase> <decision> <why> <evidence> <result>`: `phase` is a task id, or `board`, `crew`, `start`. Say each row the way you would tell a teammate what you did. Evidence is a pointer — a report number, `file:line`, a commit, a screenshot — never prose. Log a fork chosen with its alternative, a pivot or revert with what triggered it, a step waiting on the user, each crew; not every action, and not what the nest already records. The log is append-only: a wrong call gets a new row that supersedes it. When a new session picks the swarm up, its first row has phase `start` and names the rows it did not write. `run` and `show` print the rows added since you last looked. The log stays in the nest; a decision that touches what the user wanted is told when it is made.

## The crew

Every bee runs headless, on every host and every system: no window, no prompt, its output in a file. `run` starts them that way; a bee the queen starts herself is started the same way.

A task carries `models`: the list of `[harness, model, effort]` it may run on, in the order to fall back. The queen fills it from `../_shared/models.md` and what this machine answers to (`claude`, `codex`, `agy`); with Claude and Codex both in the list, a model that runs out, stops answering, or may not write the task's paths costs nothing but the switch. A model whose bees end twice in a row having done nothing is taken out for the run, and `run` says so. Each crew goes into the decision log: kind, count, model and effort, and why.

| Kind | Does | Pick |
|---|---|---|
| Scout | reads and records each find with the lines that show it; changes nothing | two passes over the same ground by two different models that never see each other's finds — one strong, one cheap; never two cheap ones in place of a strong one |
| Worker | builds one task inside its paths | Codex for work given as a goal and its acceptance; Claude for exact procedure or structured output |
| Reviewer | the one independent review at the end: takes the finds one at a time from the nest, grouped by the file to read, and answers only whether the author read the files correctly | a strong model that produced none of what it judges; for a change to the tree, a guard through `$baransu:review` on another model family |
| Writer | the summary a person reads, naming every item | the prose row of the model table, falling back to Claude |
| Measurer | benchmarks and end-to-end runs, on a frozen tree | any, one at a time |
| Left-shift | started by the nest, not by the queen: finds why bees hit the same thing and proposes where to fix it | its row in `../_shared/models.md`, which the nest reads itself; `set watch` only to use another, or `off` |
| Lint | writes the static check it is handed, through `$baransu:lint` or before the nest's writes, and judges nothing; owns `.claude/lint/` | the cheapest Codex model that writes a check reliably: a headless Claude may not write there |

A place two scouts reported independently is almost always real; a place only one reported is real about one time in four. `finds` and the reviewer's view show how many models saw each place.

Prepare credentials, and anything else that raises a permission prompt, once before the first bee. For work repeated over many items, send one bee first, turn what it did into the brief, then send rounds that double, and stop a round when fewer than two in three succeed.

## The loop

1. **Lay out the nest.** Start from what is already in place: the roles, rules and running work the user set up before this run each get their place, or the reason they have none is said. Say what done looks like, `init` the nest with its seats, `set` the goal and `add` the tasks, each after the tasks it depends on, with its brief, its paths, its models and its acceptance. For a job that looks for something, `set standard` first: what counts, in words a bee can apply, and the kinds a find can be. Tell the user what you understood they want and what you had to guess. Start without waiting; only a step that waits for the user, as Whose call it is draws it, holds its own task.
2. **Run.** `run`, in the background, fills every free seat — the longest chain behind first — starts each bee, settles each one that ends, and keeps going. It comes back only when something needs the queen: a question, a fix the left-shift bee proposes, a task that became a gap, a report no command can check, a model taken out, nothing left that can start, or everything done.
3. **Deal with what it stopped for**, as When something goes wrong lays out, and `run` again. While it runs and a seat would stay empty, find work: split the largest task not yet started, add a scout to read ahead, or prepare the checks for what is done.
4. **When the bees' work is in**, one review: for finds, a reviewer task that depends on every scout, then a writer task that depends on it; for a change to the tree, a guard on the merged change, and any claim only a run can settle goes to `$baransu:prove-it`. Each thing the review finds wrong is a new task for its owner and goes through the loop; when those are done they are checked once more, and whatever is still found goes into the report instead of another round.

## What a bee gets and gives back

A bee is given one line: the nest's `brief` command with its pass. The brief the nest prints stands alone: the task, the job it belongs to, what the queen wrote for it, the paths it owns, the rules — no commit, nothing outside its paths, nothing written under the nest, a step it must not take alone is a question — how its work will be checked, and the exact commands that take its finds, its one question and its report. So what the queen writes in a task's `brief` is only what the nest cannot know: the files to read first, the interface it reads or writes, the repo's own rules, and for a measurement the exact version and the method.

The bee's last act is its report: what it did, and for anything it ran, the command and what it printed. It does not finish while a job it started is still running, and its report says so.

## Whose call it is

A swarm ends before anything ships, so nearly every decision in it can still be changed. The queen makes it — a choice of approach, design or taste, and every step inside the run: restarting a process the run started, freeing memory, retrying, reordering, splitting again — and logs it: what she chose, why, and the alternative. The user reviews those records before shipping. What waits for the user is what `../_shared/loop-contract.md` §2 holds — in a swarm mostly deleting data the run did not make, an account, a deploy, a message to anyone — and it holds its own task and no other. When the user's words can be read two ways that would change different files, she takes the likelier reading, starts with the tasks that hold under both, logs it as a guess with the other reading beside it, and tells the user at once; an answer that differs reopens only the tasks that rested on it. What counts stays the user's: a find the standard does not settle is never decided by a bee or by the queen — the reviewer marks it `unsure`, and those whose answer would change what the user gets are put to them together, as one question about the standard with the queen's pick wherever one answer settles several; the answer goes into the standard. A host permission prompt is not a decision: the queen approves the step on her side; if the host still asks, she tells the user where the click is waiting, and when the same prompt keeps coming she shows the exact allow rule, never editing the user's settings herself.

## When something goes wrong

- **A bee ends without a report** — it is called back once: the nest starts another bee that carries on the same attempt, and a bee you dispatched yourself gets one message to finish. A second silence fails the attempt.
- **The acceptance command fails, or an attempt fails** — a fresh bee takes the second attempt; a second failure makes the task a gap, and `run` stops to say so. Before another bee takes the task's paths, stop anything the vanished bee left running there.
- **A question** — the nest blocks the task and `run` stops with it. `answer` with the decision or the user's words, then `resume`: the next bee on the task is given the question and the answer, and with every seat taken the nest keeps the `resume` for `run` to carry out when one is free. A question the queen may settle is decided and recorded as Whose call it is lays out; a step only the user may allow is put to them once, never allowed on their behalf, and every other task keeps going. Steps waiting on the user at the same moment go out together, each with the queen's pick, the evidence for it and its risk. A second question in one attempt fails it. Work a bee was not given is never sent to it: it is a new task, `add`ed.
- **A broken environment** is not the bee's failure: put the fix in the nest, then `answer` and `resume` once it is done; the attempt is not spent. The same task's environment breaking again fails the attempt.
- **A model taken out** — its tasks go to the next model in their lists by themselves. A task with no model left goes to a bee the queen starts herself (`dispatch`), after a `fail` when it is still `running`.
- **What the next bee would trip over too** is left-shift's to find and judge (`../left-shift/SKILL.md`): some of it is the queen's own mistake, and a bee that got round a pit does not say so. The nest notes every command of a bee that was refused or failed, and when two bees have hit the same thing it starts a left-shift bee by itself, while the others keep working. That bee looks after the road only: it judges no bee's work, stops nobody and changes nothing. When nothing is worth changing it ends quietly; otherwise `run` comes back with what it proposes: the pit removed, a line every later bee reads (`set rules`), a tool corrected, or a static check for the lint bee when a fixed rule can tell right from wrong. The queen decides what goes in, puts it in before the next `run`, and accepts the task with what she did; what she leaves out goes into the decision log with her reason. What the next swarm would meet too is fixed outside this nest, which ends with the run.
- **Too big** — half done, out of time — `split` it from its bee's report, rather than retrying it whole; a second bee on the same task falls into the same hole.

## Report

First check the decision log told the truth. Walk this session's own transcript — never another conversation — against the rows this session wrote: every row a real decision or action, every evidence pointer showing what its row claims, every fork, pivot or abandoned approach that shaped the work logged. Correct the log with rows that supersede, never by editing. Then have one bee on a model family other than the queen's (`../_shared/models.md`, the independent-reader row) read the log and the transcript and flag what the user should look at: decisions with weak or no evidence, verification claimed but not shown in the transcript, choices that look risky in hindsight, and gaps a quick read would miss.

What is flagged, and the model that read it, go into the log; what turns out wrong is put right before you speak.

Then tell the person how it came out, beginning from their own words: what they can now do, where it falls short and why, what nobody has checked, and the few things that are truly theirs to decide. The rest is in the nest, and one line says so.

After the report, `close` the nest: it stops any bee still alive and leaves only `nest.db`. A nest that holds a task for the user stays open until that is settled.

## Not-for boundaries

- One bounded task for a cheaper model → delegate it; a swarm is for several bees.
- A question one strong model can answer by reading → ask it; a swarm costs more and takes longer.
- Two independent designs of one shape → `$baransu:draft`.
- Reviewing finished work → `$baransu:review`.
