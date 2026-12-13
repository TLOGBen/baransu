# nest — the program that keeps a swarm or a review

`scripts/nest/nest.mjs` (beside this file) is the swarm protocol as a program over one SQLite file, `<nest>/nest.db`: every command is one legal move in one transaction, an illegal one is refused with the reason and exit 1, and the nest is left as it was. It prints one line per change (`T12: running → verified`) and then the status line. Node 22.5 or newer (`node:sqlite`), no dependencies.

```
node <_shared>/scripts/nest/nest.mjs <command> <nest> ...
 queen
  init <nest> [seats]                        seats <nest> <n>
  set <nest> standard|goal <text|@file>      gate <nest> <id> find|report <command...>   (gate <nest> <id> off)
  add <nest> <task-json|@file>               split <nest> <id> <parts-json|@file>
  run <nest>                                 dispatch <nest> <id> <bee> <model> <effort>
  ask <nest> <id> queen|user|env <question>  answer <nest> <id> <answer>
  resume <nest> <id>                         accept <nest> <id> <evidence>
  fail <nest> <id> <reason>                  log <nest> <phase> <decision> <why> <evidence> <result>
  show <nest>                                read <nest> <id>
  finds <nest> [real|not|unsure|open] [long] out <nest> <unit>
  close <nest>
 bee (each with --as <unit>:<pass>)
  brief <nest>                               find <nest>            (JSON on standard input)
  question <nest> queen|user|env <text>      report <nest>          (text on standard input)
  review <nest>                              verdict <nest> <find> real|not|unsure <reason>
  items <nest>                               summary <nest>         (text on standard input)
```

`<nest>` is the nest folder, three levels under the project root: `.codex/swarm/<slug>/` for `$baransu:swarm`, `.codex/review/<slug>/` for `$baransu:review --full`. Text a command takes is its remaining words, `@<file>`, or — with none, or `-` — its standard input.

## A task

`add` takes `{"id"?, "title", "kind", "paths"?, "depends"?, "brief"?, "accept"?, "models"?, "allow"?, "limit_s"?, "judge"?}`; without an id it gets the next `T<n>`.

| Field | Holds |
|---|---|
| `kind` | scout, worker, reviewer, writer, measurer or lint |
| `paths` | what the task owns. A file or a folder, and a folder owns everything under it; stored in one spelling — forward slashes, no `./`, `.` or `..` segments, no trailing slash, relative to the project root — and compared in that spelling and in one case. A glob and a path that leaves the project are refused |
| `depends` | task ids already in the nest, so dependencies cannot form a cycle; `split` checks for one |
| `brief` | what the queen tells the bee beyond what the nest prints |
| `accept` | one command line. When the bee reports, the nest runs it from the project root; exit 0 verifies the task, anything else fails the attempt. Its output is kept as a report of type `check` |
| `models` | `[[harness, model, effort], …]`, harness `claude`, `codex` or `agy`, in the order to fall back. An `agy` model is named without its effort — `["agy", "gemini-4-neon", "high"]` — and one given joined, as `agy models` lists it, is split back into the two. `run` starts the first one not taken out. A task without it is started by the queen with `dispatch` |
| `allow` | extra tool rules for a Claude bee, such as `Bash(npm test:*)` |
| `judge` | for a reviewer task, whose finds its bee may judge: `other-model` (the default) — only finds another model wrote; `other-bee` — any find another bee wrote, for a host that has one model family |
| `limit_s` | seconds a bee may stay silent — no command to the nest — before it is stopped; 900 by default |

## What the nest holds

| Table | Holds |
|---|---|
| `tasks` | one row per task: its fields, `state`, `attempt`, `owner`, `questions`, `env_fixed`, `awaits` (`from` queen, user or env, `question`, `answer`), `answers` given so far, `evidence` |
| `units` | one row per bee: its task, harness, model, effort, pass, process id, when it was born, last spoke and ended, and why |
| `reports` | what bees and the nest wrote about a task: type `report`, `question` or `check`, the attempt, the unit, and whether a command has acted on it (`read`) |
| `finds` | what scouts found: the place (`file`, `line` of the first cite), the text, the kind, every cite with its quote, its named `fields`, the model that wrote it, and the reviewer's unit, verdict and reason |
| `decisions` | the decision log, and which rows the user has been shown |
| `gates` | the checks run before a find or a report is taken |
| `models` | for each harness and model, how many bees in a row ended having done nothing, and whether it is taken out |
| `meta` | seats, goal, standard, summary, and `head`, the commit the nest was laid out at |
| `output` | each ended bee's own output, its last 20,000 characters |

A bee's output can only go to a file while it runs, so `logs/<unit>.*` exists for a living bee; the moment the nest settles a bee it moves that output into `output` and deletes the files. `out <nest> <unit>` prints it; nothing reads it but a person looking into a bee.

## States

| State | Means | Moves to |
|---|---|---|
| `waiting` | a task it depends on is not `verified` | `ready` when all are; `gap` when one is a gap — rechecked after every command that changes a state; `split` by `split` |
| `ready` | can start; while a held task owns one of its paths, `show` says it waits for that task | `running` by `run` or `dispatch`; `split` by `split` |
| `running` | a bee has it and a seat | `blocked` by a question; `verified` by its acceptance command, by `accept`, or for a scout, reviewer or writer by its report; `ready` or `gap` by a failed attempt; `split` by `split` once its bee has reported |
| `blocked` | waits on the queen or the user; keeps its paths, frees its seat | `running` by `resume` once answered — with every seat taken the nest keeps the `resume` and `run` carries it out when a seat is free; `split` by `split` |
| `verified` | done, with its evidence | — |
| `gap` | could not be done or shown; two failed attempts, or depends on a gap | — |
| `split` | replaced by its parts; what depended on it depends on all of them | — |

## What `run` does

Every three seconds, in one transaction: it settles each bee that has ended or gone silent, then fills the free seats. It returns, with the status line, the board and the new decision rows, as soon as one of these is true: a bee asked a question; a task became a gap; a task reported and has no acceptance command; a model was taken out; a task has no model left; nothing is running and nothing can start; every task is verified or a gap. Bees still working go on working; the next `run` finds them.

Settling a bee whose task it still owns:

| What the bee left | The nest does |
|---|---|
| a question | blocks the task (`ask`), and stops |
| a report, and the task has `accept` | runs it: exit 0 verifies, anything else fails the attempt |
| a report from a scout | verifies it when it recorded at least one find: every find was checked as it was written. With no find, `run` returns for the queen to read the report and accept or fail it |
| a report from a reviewer | verifies it when no find it may judge — another model's, or with `judge` `other-bee` another bee's — is left unjudged; otherwise, when this bee judged at least one, another bee carries on from the nest and the attempt is not spent; a bee that judged none fails the attempt |
| a report from a writer | verifies it: `summary` already refused a text that did not name every item |
| a report from any other task | stops for the queen to `read` it, then `accept` or `fail` |
| nothing | fails the attempt. A reviewer that judged at least one find is carried on instead |

A bee that ended having written nothing counts against its model; two in a row take the model out for the run.

On Windows a bee's shell can be Windows PowerShell even when its harness names `pwsh` — Codex's sandbox runs `powershell.exe` 5.1 — and that shell pipes text to a program as ASCII, so every non-ASCII character reaches the nest as `?`. The brief there tells the bee to start each such command with `$OutputEncoding = [System.Text.UTF8Encoding]::new($false);`, and `find` and `summary` refuse a text with no non-ASCII character and three `?` in a row, unless it came from an `@file`, which no shell re-encodes: a text that really holds `???` goes in a file.

A bee is one headless process, started without a window: `claude -p` with a short system prompt and only the tools its kind needs, `codex exec`, or `agy -p` with the allow list in `agy-settings.json`. Its whole prompt is the `brief` command with its pass.

## Closing

`close` ends a run's footprint: it stops every bee still alive and records why, moves what is left in `logs/` into the nest, deletes the stored output of every bee whose task was verified (the output of a bee whose task failed, became a gap or never finished stays, for whoever traces it), folds SQLite's side files back into `nest.db`, compacts it, and deletes `logs/` and `agy-settings.json`. What is left is the one file, which `show`, `read` and `finds` still open. A nest records one run against one version of the code: `init` stores the commit the repository was at and `show` prints it. The quotes were checked against the working tree as it stood during the run, uncommitted changes included, so the commit says where the run started, and a find's line numbers are not to be trusted once the files have moved on. `$baransu:wrap` closes every nest before it archives `.codex/swarm/` and `.codex/review/`; a nest whose bees are still running cannot be moved.

## Finds

A find is `{"text", "kind", "cites": [{"file", "line", "quote"}, …], "fields"?}`; the first cite is the place, and `fields` is an object of named texts for whatever else the job says a find carries. A scout cannot record two finds of one kind within three lines of one place, and sees no other scout's finds. How many different models reported within three lines of a place is shown wherever a find is. `finds … long` prints each find whole, with its fields, cites and verdict. `review` hands a reviewer one find at a time that another model (or, with `judge` `other-bee`, another bee) wrote and nobody has judged, ordered by the second cite's file so that one read serves several; `verdict` is `real`, `not`, or `unsure` for a find whose facts are right and which the standard does not settle. `items` lists what is `real` or `unsure` and each task that ended; `summary` refuses a text that does not name each `real` or `unsure` find and each gap as `#<id>`.

## Commands and the model

The task protocol is model-checked in this repo's `.claude/hypothesis/swarm-protocol/` (`model/Swarm.tla`, rules in `model/SwarmRules.tla`). Each command implements these actions; `/hypothesis --maintain` compares the two. Finds, verdicts, the summary and model fallback are not in the model.

| Command | Model action | Notes |
|---|---|---|
| `init` | `Init` | `seats` is the number of `Workers` |
| `seats` | — | changes the constant `Workers` between steps; not a transition |
| `add` | `AddTask`, then `Promote` / `Cascade` | a shared path is allowed and printed, as the model's t1 and t2 share one; it is refused when the task would start |
| `run` (filling), `dispatch` | `Start` | `Free(w)` is fewer `running` tasks than seats; a task not `ready`, and one whose path a held task owns (`PathsFree`), does not start |
| `run` (settling) | `Take` on `ev`, `noev`, `none`, `blockedLead`, `blockedUser`, `envFail`; then `Verify`, `Retry`, `FailAttempt`, `Ask` | the acceptance command's exit is the evidence (R1); a bee that left nothing is called back once — another bee carries on the same attempt, the model's `ResumeWorker` — and a second silence fails the attempt. A reviewer that judged part and ended is `Take` on `partial`: another bee carries on, once per attempt in the model, bounded by the finds left in the program |
| `ask queen`, `ask user`, a bee's `question` | `Take` on `blockedLead` / `blockedUser`, and `Ask` for the user; a second question in one attempt: `Take` → `FailAttempt` | `questions` is the model's `blocks` |
| `ask env` | `Take` on `envFail`; with `env_fixed`, `FailAttempt` | `env_fixed` lasts across attempts, as `envFixed` does |
| `answer` | `Answer` (user); the deciding half of `AnswerLead` (queen, env) | one answer per question |
| `resume` | `ResumeAfterUser`; `AnswerLead`, which sets `env_fixed` for env | the answer goes into the task; the bee that carries on reads it in its brief. With no `Free(w)` the step waits in the nest and `run` (filling) takes it before it starts a `ready` task |
| `accept` | `Take` on `ev`, `Verify`, then `Promote` / `Cascade` | refused without an unread report (R1) |
| `fail` | `Take` on `noev`, `Retry` or `FailAttempt` | ends the task's bee in the nest |
| `show` | reads only; what `Compact` recovers from; `MarkPathWait` | `can start` lists `Startable` tasks, longest chain behind first (R12); a `ready` task's `waits for` is `Holder(t)`, worked out each time rather than stored, so it is never stale |
| `split` | not in the model | the model treats the parts as `AddTask`. It takes a task not yet ended — `ready`, `waiting`, `blocked`, or `running` once its bee has left an unread report |
| — | `StartJob`, `JobDone`, `Report`, `Vanish` | the bee's own steps; the program never acts for a bee |
