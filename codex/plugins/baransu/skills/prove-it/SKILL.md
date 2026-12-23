---
name: prove-it
description: "When it has to be shown that something works, is fixed or is really broken, don't take anyone's word for it: open this before you run it, and use the real app the way its user does."
metadata:
  version: 1.0.0
compatibility: Designed for Claude Code; ported to Codex.
---

Arguments the user may give after `$baransu:prove-it`: `[claim | finding | change | feature] [--maintain]`.

# prove-it — what you say does not count; prove it

A claim is not a fact until a run shows it. That holds in both directions: a problem someone reports — a `$baransu:review` finding, a bug report, a suspicion — is real only when a run makes it fail; work someone says is done — a fix, a feature, "tests pass" — is done only when a run shows it working the way its user uses it. Whoever made the claim, the author, a reviewer, or the model itself, the claim is the input and the run is the verdict.

`$baransu:review` only reads and leaves the run to the author; this skill is that run. Its record is what `$baransu:review` weighs a claim against.

All user-facing output is in Traditional Chinese; keep commands, paths, identifiers, and quoted output in their original form, and explain each technical term where it first appears.

## Outcome Contract

- **Outcome**: Each claim in scope ends as proved, disproved, or unreachable on this version, shown by driving the real app along its user's path — and, for a claim about every case, by the hypothesis that covers it (`$baransu:hypothesis`) — with evidence that survives cleanup.
- **Done when**: Every claim is written as one sentence a run or a hypothesis can settle; the recipe's doctor passed before the first drive; every claim has a verdict and its evidence; nothing was weakened to reach a verdict; everything the run started is torn down and the evidence is still at its named location.
- **Evidence**: The record — commit and working-tree state, platform, every command run, and per claim the action driven, the resulting state, and the side effects captured; for an every-case claim, the hypothesis's area and the version its README names, the rerun command and its output, and each path replayed on the app.
- **Output**: Traditional Chinese report in the conversation; the record at `.codex/prove-it/records/<short-sha>-<slug>.md` with its evidence beside it, which the project's git does not keep and `$baransu:wrap` archives; the run recipe at `.codex/prove-it/recipe.md`, its feature map under `.codex/prove-it/features/`, and the replays kept under `.codex/prove-it/replays/` (§5), all kept in the project's git. Hypotheses are `$baransu:hypothesis`'s, under `.codex/hypothesis/`; this skill reads them and never writes them.
- **Automation**: ultracode=neutral, loop=assisted（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）

## 1. Turn each claim into one sentence a run can settle

Collect the claims in scope and write each as what a user would see:

- **A problem claim** — a finding, a bug report: the trigger and the wrong result（「按下 diff 按鈕後，『已送出』掛滿 30 秒，其間其他按鈕按不動」）. A `$baransu:review` finding already carries its trigger in its chain; use it.
- **A done claim** — a request, a commit message, a changelog line, a plan's Building section, "tests pass": the action and the right result（「按下專案按鈕會在輸入框放入 `/cmd `，不送出」）.
- **A claim about timing or order** — a pending mark that must clear, a lock, a retry, a timeout — keeps its moments（「從送出起最多 30 秒」）, because the run has to make those moments happen.
- **A claim about every case** — every order of steps, every input up to a size（「取消與重跑不論怎麼交錯，會簽清單都不會跟旗標不一致」）— is written with its scope; a run can only sample it, so it is also settled by a hypothesis (`../hypothesis/SKILL.md`), read through its README. When no hypothesis covers it, invoke `$baransu:hypothesis` on the claim first; a verdict that rests on rules nobody has confirmed yet carries their 未經確認.
- **A claim about a number** — a speedup, a regression, a latency, which option is faster（「匯出在 6 萬列資料集上 p50 快 30%」）— keeps its unit, its data, and its load, and is driven as `references/benchmark.md` describes.

Pin the version before anything runs: the commit, and whether the working tree differs from it. A record that cannot name its version proves nothing about any version.

## 2. Have a recipe that runs this app

Use `.codex/prove-it/recipe.md`. If the repo has none, build it as `references/recipe.md` describes — launch, doctor, drive, evidence, cleanup, and a feature map, all from this repo's own commands — and prove it once on one feature before relying on it. If the repo does not build or start as it is, that is the finding: say so precisely, write no recipe — one written against a broken base teaches wrong steps — and go on with the claims that need no running app; with none left, a driven run ends with `no progress: the base does not build or start`.

## 3. Drive each claim

Run the doctor before the first drive and again after anything surprising. Look under `.codex/hypothesis/` for each README that lists, among what it covers, a file the claims touch: a claim whose files a hypothesis covers is read against it too, whatever kind of claim it is. Then, per claim:

- **Drive the user's path.** A test-only entry, an internal setter, or a mock past the production boundary proves nothing about the path a user has. A dry-run proves only what you saw it skip — files, network, refs — not what its name promises.
- **Capture the action and what it changed** — the screen, and also files written, rows stored, messages sent, exit codes, logs. A success message alone is not the stored result; read the result back from a second view.
- **A problem claim** is proved when the run reproduces the wrong result from the stated trigger, and disproved when the trigger, driven as stated, gives the right result. Record which; a finding the run disproves goes back to its author with the run, not silently dropped.
- **A timing or order claim**: make the bad order happen in the real app — slow a step, stop it midway, run two at once, wait out the limit — and check the promise after each step.
- **An every-case claim**: read the covering hypothesis's README — what it covers, the version it describes, its rules and its commands. The code it covers has changed since that version → invoke `$baransu:hypothesis --maintain <area>` at once and read again; record 「過期」 meanwhile, never a verdict. Every rule 守住 → rerun the README's full command in a scratch dir and record the output here, never in the area. A rule 被打破 → replay each path on the real app with forced order: map each step of `paths/P<n>.md` to the feature file whose entry point performs it, at replay time and in this record only; a step no feature file reaches gets a feature file written first, then the replay goes on. A source with no app to start — a library — is driven through its public functions, called the way its callers call them; the forced order comes from a hook on each request's own thread (a trace hook that holds it before a line) or from a store that gates each read and write, never from editing the source. Drive the user's path too where one exists: the hypothesis holds within its bounds, the drive proves the path it took. A hypothesis is 成立 or not and its rules 守住 or 被打破; this skill proves it, and its own verdicts stay 證實／推翻／無法到達.
- **A number claim**: answer every question in `references/benchmark.md` with evidence from runs, and record the verdict, run count, range, and limiter it names.
- **Unreachable**: when the seed data or the environment cannot reach the claim, record the prerequisite (auth, platform, external state) and the route tried. Never weaken a drive until it passes, and never report one entry point as proved through another.

Any step with an effect outside this machine — sending a message, deploying, charging, publishing, writing shared data — needs the user's own words naming that effect and its target, said here or written into the loop prompt or the plan that drives the run, or a test mode whose skipping you saw in this run. Without them the step is not run: the claim is unreachable with that effect as its prerequisite, the report says `needs input`, and the other claims go on.

## 4. Record and report

Write the record with the version, the platform, every command, and per claim its verdict with the evidence and where it lives — under a working name outside `records/`, moved into `records/` only once it is complete, so a reader there never meets a half-written record:

- **proved** — for a done claim, it works as stated; for a problem claim, the problem is real.
- **disproved** — the run shows the opposite of the claim, with what was expected and what happened.
- **unreachable** — with the prerequisite.

A failure of the app is a finding for the user: report it, never edit product code to make it pass, and never rewrite the claim to match what happened. A gap in the recipe — the app works but the drive could not reach it — is fixed in the recipe and driven again before any verdict. Cleanup stops only what this run started, never by process name, and never removes evidence.

Close with one line:
「prove-it 完成：{P} 項證實、{D} 項推翻、{U} 項無法到達；紀錄：{record path}；版本：{short-sha}{，工作目錄有未提交改動}。」

## 5. Kept as a replay, when the person wants it

When a proved journey can be replayed without a model — a script starts the program the host would start, feeds it the host's input and reads the result back as data, with no agent and no person deciding anything on the way — offer once, after the report, to keep it as a replay a new session or a person with no AI can rerun; never do it unasked. On a yes, follow `../_shared/regression.md`, building the replay as `references/replay.md` says:

- Write `.codex/prove-it/replays/<feature>/`: the replay script, its journeys with their inputs and expected read-backs, and `check.toml` — the promise from the proved claims and its source in the feature file, `covers` from the feature file's covered source files, and the admission: the planted fault that turned it red and the line that showed it.
- A quick replay finishes within 420 seconds from a cold start. When it does not, cut a smaller scope or move it to `full`; never raise the limit.
- Copy `../_shared/scripts/verify-run.py` to `.claude/verify/run.py` when that file is absent or its `VERSION` is older, then, with the replay passing on the code as it is now, run `python .claude/verify/run.py sync <feature>/<id>` and `admit <feature>/<id>`; the runner records both. In the same step, when the project's `.claude/lint/` lacks the two runner checks, hand them to `$baransu:lint` (its "The runner's two checks"), so a broken or unchecked promise stops `$baransu:wrap`.
- Create or update the project skill `.agents/skills/verification/SKILL.md` from `../_shared/regression-skill.md`, listing each replay by its id and folder.

Tell the person plainly, and say it in the project skill too: a replay proves only what its script feeds the program and reads back. Whatever a model or a person decides on the path — what an agent chooses to do next, whether a screen reads right — is outside it and stays a live `$baransu:prove-it` run.

## 6. Keep the recipe honest (`--maintain`)

The recipe, feature map and replays rot as the app changes. Unnamed, `--maintain` turns on per `../_shared/auto-flags.md` for what the run is about to rely on: before the first drive, each feature file the claims reach whose recorded commit predates a change to the files it covers gets its part of this pass first, and the whole pass runs when the doctor fails because of the recipe itself. Under `--maintain`, follow `references/maintain.md` (a hypothesis whose covered code changed is `$baransu:hypothesis --maintain`'s, not this pass's): cover every feature from source and drive every feature live once, then sort each gap as the map being out of date, the recipe unable to reach working behaviour, or the app being broken — only the first two are fixed here; the third is reported.

## Not-for boundaries

- Reading a change against what was asked, without running it → `$baransu:review`; it reads this skill's record as evidence.
- A failure whose cause is unknown → `$baransu:hunt`.
- Writing or fixing tests → implement under `../_shared/tdd.md`; this skill drives the app, it does not author the suite.
