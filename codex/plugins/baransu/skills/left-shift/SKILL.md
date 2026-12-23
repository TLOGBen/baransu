---
name: left-shift
compatibility: Designed for Claude Code; ported to Codex.
description: "When the next agent shouldn't run into the same problem again, or you want to know which problems cost the most time, open this before you fix anything, and fix it at the source."
---

# left-shift — the next stranger gets it right the first time

The next agent has not seen this conversation, and the user is often away: leave what you learned where that agent must pass, and the user's choices where they will see them, and go on.

What you leave is a sign at a gate. The earlier the gate, the more agents walk through it, and most of them are on another errand. The one who was about to fall in has to see at once that the sign means them; everybody else has to be able to read it and walk on as before. A sign that turns the others back costs more than the pit did, and nobody reports it: they do what it says, and the work they were sent for quietly comes out as something else.

## Outcome Contract

- **Outcome**: The root cause is fixed at the earliest point the next agent must pass, and agents who pass there on other work go on as before; or it is left alone because fixing costs more than it saves.
- **Done when**: The change is in place, or its root cause and location are in the report because it was not yours to make. The pit is solved only when later strangers pass it.
- **Evidence**: The failure as it looked, and a count, or an estimate called one.
- **Output**: One closing sentence in Traditional Chinese: what was changed and where, or what the user must decide; else nothing. For 最貴的坑是哪幾個, the script's table.
- **Automation**: ultracode=neutral, loop=not-drivable（it runs inside the work that met the problem）

## Which step was out of place?

Look only at the work of the project you are in: what it was for, and the steps it took, in order. Where a step was done twice, undone, or kept the user waiting, find the step that should have come before it and came late, was missing, or was written wrong. Then say the order in which none of it would have happened. The root cause sits where that order is written: the project's skill, README, script or instructions.

A step moved forward is paid by every later run. A cheap look goes first; a dear one that is seldom needed stays where it is.

A skill kept in the project's own folder is the project's. A plugin, package or tool that is only installed here is not, and neither are the skills it brings, even when its repository lies on the same disk. How the project uses it may change; its source is not looked into. If it got in the way, the report gets one line for whoever works on it: what was run, what it said, what was expected. Error messages and the script's table are clues to a step out of place, not the list to work through.

## Is it worth fixing?

A small change that makes the pit disappear needs no arithmetic. What cannot be reproduced becomes no rule. Otherwise weigh what the hit itself costs:

- **1**: only the agent's time, even when a check refused something dangerous, since the harm did not happen.
- **3**: somebody waits, or work is redone.
- **10**: it cannot be undone, or it hurts someone else. Fix it at first sight, paying or not.

It pays when **(minutes lost in 90 days × weight + 20 × pull-backs in 90 days) × the share the fix will catch** is larger than **the minutes to make the change + what later agents pay in 90 days**.

- **Minutes and pull-backs** of the user are in the script's table; estimate where it prints `—`. The first sighting counts. Where words already stand, today's count is what they left over.
- **The share** comes from a replay for a stop, and is a half when nothing better is known.
- **Later agents pay** about a second each for a standing paragraph (their number is above the table). A stop costs each agent it refuses its row's minutes divided by its times, or about ten seconds if it is new.

## Where does the fix go?

As early as possible:

1. **Make the pit disappear.** Check first whether the tool's current version, settings or changelog already solves it. Correct a wrong README; add no note. In a project's own code: one owner per piece of state, one way per task with the old ways deleted, a type that cannot hold the bad state.
2. **Tell beforehand**, in words that say which work they are for. Every line is there because somebody cannot see something. Find the line that already covers the same blind spot and make the two one, nearer the root cause. Where many agents read, a line goes in only when one comes out: merged, or removed because nobody meets its pit any more.
3. **Stop the act**, if what words leave over still pays, or at weight 10. A stop nobody was told about hits every stranger once.
4. **Check afterwards.**

| Place | Who meets it |
|---|---|
| the text that tells the agent to do it: README, error message, skill, tool | anybody who uses it |
| the software on this machine and its settings | every agent on it |
| `~/.claude/CLAUDE.md` | Claude Code agents, except Explore and Plan |
| `~/.codex/AGENTS.md` | Codex |
| a PreToolUse hook in the user's Claude Code settings | every Claude Code agent; it sees timeout and background |
| a Stop hook in the user's Claude Code settings | main conversations, when a turn ends |
| a project's `.claude/lint/`, written only through `$baransu:lint` | main conversations; subagents meet its stops, not its advance notices. A preset check belongs to the plugin: the next sync overwrites a change to it |
| Claude Code project memory | its main conversations |
| a project's `AGENTS.md` | Codex agents working in its scope |
| Codex hooks in `~/.codex/hooks.json` or under `[hooks]` in `~/.codex/config.toml` | Codex agents. Use `PreToolUse` to block a tool call or `Stop` to keep a turn from ending. Codex skips a new or changed hook until the user has reviewed and trusted it, so a stop you write here does not run yet; that step is the user's |

Everybody in the right column reads what you put in the left one, whatever they were sent to do. So before words go in, look for the work that lives on what they forbid: a line against stopping to ask, learned on a job that was handed over, will also silence a discussion, whose whole point is to ask. Name the situation the lesson was learned in, and say how the other work goes on: “in a discussion, say what you see, ask, and wait for the answer” keeps it alive; “a discussion is exempt” does not.

A rule you add carries its date, reason and original failure, so that whoever adds the next one can see whether yours may go.

**The user's part** is what `../_shared/loop-contract.md` §2 holds, and also installing software or changing a system setting; a fact or a way round a pit goes in unasked. Hold that step alone, finish the rest, and report it with the place to fix it.

**Loosening** is letting a real hit through, or any change to a check that guards what cannot be undone. A real hit is a call where the harm or lost time would have come. Making any other check exact is not, if a replay with `--all` of what only the old one refuses shows no real hit.

## Did it work?

Replaying the original failure settles a fix that takes the cause away and a pit few agents meet. The agent you replay it with is a real one: it holds the user's files and accounts, and does what it is told. Give it a folder of its own under the system's temporary directory and nothing beyond it (`codex exec -s workspace-write`), and delete that folder once you have read what came out. Words that many read are replayed a second time, on the work they are most likely to turn aside: it must come out as it does without them.

The script reads only Claude Code transcripts, so its verdict says nothing about a Codex-only fix such as a line in `~/.codex/AGENTS.md`. Judge it by replaying the original failure with a fresh Codex agent.

Otherwise `--fixed` compares agents from before that day with those started after it, within one project and kind (conversation, headless run, subagent):

- **解決了**: at least 30 with earlier ones to compare with came by, none hit it, and by the old shares that is luck less than once in twenty. The table's last column: about how many that takes in the same places.
- **變好了**: fewer hit it than the old shares would give, with the same limit on luck; keep counting.
- **沒變**: enough came by to show a halving, there is none; back to the ruler.
- **還看不出來**: too few came by.

A stop that yields on the second try should change what nine in ten do (`--pit` counts the calls sent again unchanged), unless it confirms a dangerous step. One that always refuses must refuse only real hits. Sharpen or propose removing one that falls short.

## Counting

`<skill>` is this folder; the script only reads this machine's Claude Code transcripts. `python3 "<skill>/scripts/pits.py"` lists the dearest pits of the last 90 days. Add:

- `--since YYYY-MM-DD --until YYYY-MM-DD` for another period.
- `--pit <name>` for a pit's row and up to ten real failures. `<name>`: from the table, or the error line.
- `--pit <name> --fixed YYYY-MM-DD` for whether a fix worked; the verdict is the last line.
- `--replay <file.py>` for what a stop would have refused; judge the ten it prints. Its `stops(tool, call)` gets the tool name and input dict of a past Bash or PowerShell call; true refuses.

Keep the real commands these print out of tracked files.

Add up rows with one cause: a guessed path gives `cat-no-such-file-directory` and `ls-cannot-access-no-such-file-directory`. A call two checks refused stands in both: an upper bound.

- `front-wait`: a foreground command held a main conversation over five minutes; lost only if other work was possible.
- `asked-and-waited`: a turn ended with a question a person then answered, sometimes in passing; look with `--pit` first.
