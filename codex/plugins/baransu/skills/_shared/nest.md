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

`<nest>` is the nest folder, three levels under the project root: `.claude/swarm/<slug>/` for `$baransu:swarm`, `.codex/review/<slug>/` for `$baransu:review --full`. Text a command takes is its remaining words, `@<file>`, or — with none, or `-` — its standard input.

## A task

`add` takes `{"id"?, "title", "kind", "paths"?, "depends"?, "brief"?, "accept"?, "models"?, "allow"?, "limit_s"?, "judge"?}`; without an id it gets the next `T<n>`.

| Field | Holds |
|---|---|
| `kind` | scout, worker, reviewer, writer, measurer, lint or left-shift; the nest adds the left-shift tasks itself |
| `paths` | what the task owns. A file or a folder, and a folder owns everything under it; stored in one spelling — forward slashes, no `./`, `.` or `..` segments, no trailing slash, relative to the project root — and compared in that spelling and in one case. A glob and a path that leaves the project are refused |
| `depends` | task ids already in the nest, so dependencies cannot form a cycle; `split` checks for one |
| `brief` | what the queen tells the bee beyond what the nest prints |
| `accept` | one command line. When the bee reports, the nest runs it from the project root; exit 0 verifies the task, anything else fails the attempt. Its output is kept as a report of type `check` |
| `models` | `[[harness, model, effort], …]`, harness `claude`, `codex` or `agy`, in the order to fall back. An `agy` model is named without its effort — `["agy", "gemini-4-neon", "high"]` — and one given joined, as `agy models` lists it, is split back into the two. `run` starts the first one not taken out. A model whose harness lets no bee write one of the task's `paths` is passed over as the task enters, and a task left with none is refused: see What a bee cannot write. A task without `models` is started by the queen with `dispatch` |
| `allow` | extra tool rules for a Claude bee, such as `Bash(npm test:*)`. None opens a place a bee cannot write |
| `judge` | for a reviewer task, whose finds its bee may judge: `other-model` (the default) — only finds another model wrote; `other-bee` — any find another bee wrote, for a host that has one model family |
| `limit_s` | seconds a bee may stay silent — no command to the nest — before it is stopped; 900 by default |

## What a bee cannot write

A bee has nobody to ask, so a write its harness would ask a person about is refused. The nest knows these places, so `add` and `split` settle it while the task is laid out instead of a bee finding out. What only the run needs goes in an ordinary folder, such as `.agent-workspace/<slug>/`. A file that has to lie in such a place goes to a harness that can write it, or, without `models`, to an agent of the queen's own session, which can ask. A task that only reads or measures such a place leaves it out of `paths`.

| Harness | Cannot write |
|---|---|
| `claude` | its [protected paths](https://code.claude.com/docs/en/permission-modes#protected-paths), at any depth, and anything in a project that itself lies in one: `.claude` except `.claude/worktrees/`, `.git`, `.vscode`, `.idea`, `.husky` and the like, and files such as `.mcp.json` and `.npmrc`. The nest does not count `.yarn` and `.pnp.*`, which a package manager writes |
| `codex` | `.git`, `.codex`, `.agents` and `.aws` at the project root, for the programs it runs as well. A bee could not report to a nest under `.codex/`, so a nest with Codex bees lies under `.claude/` on every host |
| `agy` | `.git`, `.vscode`, `.env` and `.npmrc` at the project root. No full list is published: these are named in its changelog or were seen refused. One refused write ends the bee's turn, without a report |

A path that holds such a place only deeper down, such as `.`, is let through.

## What the nest holds

| Table | Holds |
|---|---|
| `tasks` | one row per task: its fields, `state`, `attempt`, `owner`, `questions`, `env_fixed`, `awaits` (`from` queen, user or env, `question`, `answer`), `answers` given so far, `evidence` |
| `units` | one row per bee: its task, harness, model, effort, pass, its keeper's process id, when it was born, last spoke and ended, and why |
| `reports` | what bees and the nest wrote about a task: type `report`, `question` or `check`, the attempt, the unit, and whether a command has acted on it (`read`) |
| `finds` | what scouts found: the place (`file`, `line` of the first cite), the text, the kind, every cite with its quote, its named `fields`, the model that wrote it, and the reviewer's unit, verdict and reason |
| `decisions` | the decision log, and which rows the user has been shown |
| `gates` | the checks run before a find or a report is taken |
| `models` | for each harness and model, how many bees in a row ended having done nothing, and whether it is taken out |
| `bumps` | each command of a bee that was refused or failed, as the bee's own output shows it: the unit, a name for the trouble with paths and numbers taken out, the command, what came back, and the left-shift task that looked at it |
| `meta` | seats, goal, standard, rules, watch, summary, `head`, the commit the nest was laid out at, and `run`, the mark of the one `run` that may go on |
| `output` | each ended bee's own output, its last 20,000 characters |

A bee's output can only go to a file while it runs, so `logs/<unit>.*` exists for a living bee; the moment the nest settles a bee it moves that output into `output` and deletes the files. Two of them hold no output: `logs/<unit>.lock`, which the bee's keeper holds locked while the bee lives, and `logs/<unit>.stop`, which asks the keeper to end it. `out <nest> <unit>` prints it; nothing reads it but a person looking into a bee.

## States

| State | Means | Moves to |
|---|---|---|
| `waiting` | a task it depends on is not `verified` | `ready` when all are; `gap` when one is a gap — rechecked after every command that changes a state; `split` by `split` |
| `ready` | can start; while a held task owns one of its paths, or a bee whose task is settled is still leaving one of them, `show` says what it waits for | `running` by `run` or `dispatch`; `split` by `split` |
| `running` | a bee has it and a seat | `blocked` by a question; `verified` by its acceptance command, by `accept`, or for a scout, reviewer or writer by its report; `ready` or `gap` by a failed attempt; `split` by `split` once its bee has reported |
| `blocked` | waits on the queen or the user; keeps its paths, frees its seat | `running` by `resume` once answered — with every seat taken the nest keeps the `resume` and `run` carries it out when a seat is free; `split` by `split` |
| `verified` | done, with its evidence | — |
| `gap` | could not be done or shown; two failed attempts, or depends on a gap | — |
| `split` | replaced by its parts; what depended on it depends on all of them | — |

## What `run` does

Every three seconds, in one transaction: it settles each bee that has ended or gone silent, then fills the free seats. No bee starts on a task or a path that another bee's process is still on. It returns, with the status line, the board and the new decision rows, as soon as one of these is true: a bee asked a question; a task became a gap; a task reported and has no acceptance command; a model was taken out; a task has no model left; nothing is running and nothing can start; every task is verified or a gap. Bees still working go on working; the next `run` finds them. A nest has one `run`: a second one takes over, and the first ends at its next step and says so.

Settling a bee whose task it still owns:

| What the bee left | The nest does |
|---|---|
| a question | blocks the task (`ask`), and stops |
| a report, and the task has `accept` | runs it: exit 0 verifies, anything else fails the attempt |
| a report from a scout | verifies it when it recorded at least one find: every find was checked as it was written. With no find, `run` returns for the queen to read the report and accept or fail it |
| a report from a reviewer | verifies it when no find it may judge — another model's, or with `judge` `other-bee` another bee's — is left unjudged; otherwise, when this bee judged at least one, another bee carries on from the nest and the attempt is not spent; a bee that judged none fails the attempt |
| a report from a writer | verifies it: `summary` already refused a text that did not name every item |
| a report from a left-shift bee | verifies it when it begins with the word `nothing`; otherwise stops for the queen to `read` it, put in what she takes from it, and `accept` |
| a report from any other task | stops for the queen to `read` it, then `accept` or `fail` |
| nothing | calls it back once: another bee carries on the same attempt. A second time fails the attempt. A reviewer that judged at least one find is carried on instead |

**Looking at the road.** Before it fills the seats, `run` looks at `bumps`: when two bees have hit a trouble of the same name that no left-shift task has looked at, it adds one (`L1`, `L2`, …) on the models of the left-shift row in `models.md`, in that row's order, and that task takes the next free seat. One runs at a time, and what turns up meanwhile waits for the next. Its brief lists the troubles with samples, what those bees were told, what the tasks not yet started say, and the left-shift page. `set <nest> watch` names other models for this nest, or `off`. `set <nest> rules` replaces the text that every later bee finds among its rules. `dispatch`ed agents of the session leave no output here, so their troubles are not noted.

While an acceptance command runs, the nest is locked. A bee's command waits for its turn, up to 15 minutes, and a bee waiting that way is not taken for silent; a queen's command, `show` included, gives up after 15 seconds and can be given again.

A bee that ended having written nothing counts against its model; two in a row take the model out for the run.

On Windows a bee's shell can be Windows PowerShell even when its harness names `pwsh` — Codex's sandbox runs `powershell.exe` 5.1 — and that shell pipes text to a program as ASCII, so every non-ASCII character reaches the nest as `?`. The brief there tells the bee to start each such command with `$OutputEncoding = [System.Text.UTF8Encoding]::new($false);`, and `find` and `summary` refuse a text with no non-ASCII character and three `?` in a row, unless it came from an `@file`, which no shell re-encodes: a text that really holds `???` goes in a file.

A bee is one headless process, started without a window: `claude -p` with a short system prompt and only the tools its kind needs, `codex exec`, or `agy -p` with the allow list in `agy-settings.json`. Its whole prompt is the `brief` command with its pass. Its environment names its nest (`BARANSU_NEST`): a command it gives with a mistyped path, one that holds no nest, goes there.

Every bee has a keeper, a small process `run` starts in its place (`nest.mjs keep`, which nobody types): the keeper starts the bee, so both go on after `run` has returned. It holds `logs/<unit>.lock` from before the bee starts until after it has ended, and the system frees that lock whenever the keeper is gone, however it went. A held lock is what "alive" means to the nest; a process id is only there for a person to look up, since the system gives the ids of ended processes to new ones. To end a bee, a command writes `logs/<unit>.stop` and waits for the lock. The keeper ends its bee and whatever the bee started that is still running, and only then lets go; it clears up the same way after a bee that was killed or failed.

What this does not cover: on Linux and macOS a keeper killed by itself leaves its bee running, which the nest then takes for ended; on Windows the bee ends with it, unless its CLI is installed only as a `.cmd`. On Windows a program whose own parent has already ended cannot be traced to its bee, and neither can one started by such a CLI when that is killed from outside; and where PowerShell does not answer within 30 seconds, what the bee started is left running. Where `run` itself was started inside Codex's own sandbox, the keeper is not allowed to list processes: the bee ends, and what it started keeps running until it is done.

## Closing

`close` ends a run's footprint: it ends a `run` still going, stops every bee still alive and records why (when one does not stop, it is refused, names the process to end and records nothing), moves what is left in `logs/` into the nest, deletes the stored output of every bee whose task was verified (the output of a bee whose task failed, became a gap or never finished stays, for whoever traces it), folds SQLite's side files back into `nest.db`, compacts it, and deletes `logs/` and `agy-settings.json`. What is left is the one file, which `show`, `read` and `finds` still open. A nest records one run against one version of the code: `init` stores the commit the repository was at and `show` prints it. The quotes were checked against the working tree as it stood during the run, uncommitted changes included, so the commit says where the run started, and a find's line numbers are not to be trusted once the files have moved on. `$baransu:wrap` closes every nest before it archives `.claude/swarm/` and `.codex/review/`; a nest whose bees are still running cannot be moved.

## Finds

A find is `{"text", "kind", "cites": [{"file", "line", "quote"}, …], "fields"?}`; the first cite is the place, and `fields` is an object of named texts for whatever else the job says a find carries. A scout cannot record two finds of one kind within three lines of one place, and sees no other scout's finds. How many different models reported within three lines of a place is shown wherever a find is. `finds … long` prints each find whole, with its fields, cites and verdict. `review` hands a reviewer one find at a time that another model (or, with `judge` `other-bee`, another bee) wrote and nobody has judged, ordered by the second cite's file so that one read serves several; `verdict` is `real`, `not`, or `unsure` for a find whose facts are right and which the standard does not settle. `items` lists what is `real` or `unsure` and each task that ended; `summary` refuses a text that does not name each `real` or `unsure` find and each gap as `#<id>`.

## Commands and the model

The task protocol is model-checked in this repo's `.claude/hypothesis/swarm-protocol/` (`model/Swarm.tla`, rules in `model/SwarmRules.tla`). Each command implements these actions; `/hypothesis --maintain` compares the two. Finds, verdicts, the summary and model fallback are not in the model.

| Command | Model action | Notes |
|---|---|---|
| `init` | `Init` | `seats` is the number of `Workers` |
| `seats` | — | changes the constant `Workers` between steps; not a transition |
| `add` | `AddTask`, then `Promote` / `Cascade` | a shared path is allowed and printed, as the model's t1 and t2 share one; it is refused when the task would start |
| `run` (looking at the road) | `AddTask`, then `Promote` | the queen's program adds the task on her behalf; it owns no path and nothing depends on it |
| `run` (filling), `dispatch` | `Start` | `Free(w)` is fewer `running` tasks than seats; a task not `ready`, one whose path a held task owns (`PathsFree`), and one a bee's process is still on (`NoneListed`), does not start |
| `run` (settling) | `Take` on `ev`, `noev`, `none`, `blockedLead`, `blockedUser`, `envFail`; then `Verify`, `Retry`, `FailAttempt`, `Ask` | the acceptance command's exit is the evidence (R1); a bee that left nothing is called back once — another bee carries on the same attempt, the model's `ResumeWorker` — and a second silence fails the attempt. A reviewer that judged part and ended is `Take` on `partial`: another bee carries on, once per attempt in the model, bounded by the finds left in the program |
| `ask queen`, `ask user`, a bee's `question` | `Take` on `blockedLead` / `blockedUser`, and `Ask` for the user; a second question in one attempt: `Take` → `FailAttempt` | `questions` is the model's `blocks` |
| `ask env` | `Take` on `envFail`; with `env_fixed`, `FailAttempt` | `env_fixed` lasts across attempts, as `envFixed` does |
| `answer` | `Answer` (user); the deciding half of `AnswerLead` (queen, env) | one answer per question. A question a bee has recorded and no `run` has taken yet, as with a `dispatch`ed bee, is taken first, as `ask` does |
| `resume` | `ResumeAfterUser`; `AnswerLead`, which sets `env_fixed` for env | the answer goes into the task; the bee that carries on reads it in its brief. With no `Free(w)` the step waits in the nest and `run` (filling) takes it before it starts a `ready` task |
| `accept` | `Take` on `ev`, `Verify`, then `Promote` / `Cascade`; `AcceptLeaving` while the bee that reported is still leaving | refused without an unread report (R1) |
| `fail` | `FailNow` while the task's bee lives; otherwise `Take` on `noev`, `Retry` or `FailAttempt` | ends the task's bee first, and is refused when it does not stop |
| `show` | reads only; what `Compact` recovers from; `MarkPathWait` | `can start` lists `Startable` tasks, longest chain behind first (R12); a `ready` task's `waits for` is `Holder(t)`, worked out each time rather than stored, so it is never stale |
| `split` | not in the model | the model treats the parts as `AddTask`. It takes a task not yet ended — `ready`, `waiting`, `blocked`, or `running` once its bee has left an unread report |
| — | `StartJob`, `JobDone`, `Report`, `Leave`, `Vanish` | the bee's own steps; the program never acts for a bee |
