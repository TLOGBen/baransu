---
name: design-principle
compatibility: Designed for Claude Code; ported to Codex.
description: "When the user picks, refuses or corrects something for a reason that would hold across this whole project, or wants agents to know what they care about here, open this, and leave it where the next agent will meet it."
---

# design-principle — said once, and the next stranger chooses as the owner would

Asked to choose between two things, an agent mostly picks what the owner wants. It goes wrong in the middle of other work, where nothing tells it that it is choosing: it settles a tone, a shape, a place to stop, and never knows there was a question. What the owner taught the last agent does not help, because this one has not met it, and may be another program altogether.

So the project keeps a few sentences where every agent meets them, some as it starts and some as it comes to one kind of work: how the owner chooses here, and how they can tell that it came out right. Those are one sentence, read twice. Before the work it says how to choose; after the work it says whether this is it. Kept apart they drift, into a principle nobody can find in the result and a check nobody remembers the reason for.

## Outcome Contract

- **Outcome**: The project says how its owner chooses and what success is to them, more truly than before and hardly longer; or it is left alone, because what came up was a detail.
- **Done when**: The sentence stands where Claude Code, Codex and agy all read it, and the owner has seen it word for word; for the whole project, the report is in front of them and only what they picked is written.
- **Evidence**: What the owner said, refused, undid, had made again, or went to look at before they were satisfied.
- **Output**: In Traditional Chinese: the sentence as it now stands, the one it replaced, and which part of it is your guess. For the whole project, a short numbered report.
- **Automation**: ultracode=neutral, loop=not-drivable（the choices are one person's; there is nothing to repeat）
- **Telemetry**: on invocation, append one selection record per `../_shared/selection-telemetry.md`.

## A sentence worth keeping

It holds judgment, the part of the work no check can do for an agent. It may be about beauty, about how to think, about what this business is really for, about how the system is cut at its largest, about how a thing should feel in the hand. Three kinds decide something:

- a **trade**: which of two good things gives way to the other;
- a **default**: what to do when nobody said, and what would be reason enough to do otherwise;
- a **line**: what is not given up, whatever it costs. There are very few.

Each says why, and ends with its bar: what someone would see, hear or feel when it came out right, or what the owner would go and check. If the work could clear the bar and still lose what mattered, the bar is wrong. “Quality matters” is none of the three: it tells nobody what to do.

They stand in the order they win, lines first, and what `AGENTS.md` says wins over a page. So where a sentence stands is part of what it says. When two of them pull an agent apart and the owner has not said which holds, the order is your guess, and you say so.

If every file were rewritten and every tool replaced, would it still be right? If not, it is a detail. A detail goes out of date and then leads agents wrong with the owner's authority behind it, so it stays where details live: the work itself, a README, `$baransu:left-shift`. What a machine can check is given to the machine, through a type, a test or `$baransu:lint`, and only what the machine cannot see is left to a sentence. There is often an idea behind the detail, and that is what to take.

Make a sentence truer before you add one. What just happened is usually a case that an existing sentence covers badly: rewrite it so that the old cases and the new one both come out right. Add one only when none of them is about this. Few is what makes them read; when two would send an agent the same way, they are one.

Stay close to the owner's own words. They seldom say why, so write the reason you believe and tell them it is a guess: a wrong reason in front of them is corrected in a few words, a missing one never is.

Then read it as the stranger will, once on the next open piece of work here and once on a job nearby that it could turn aside. It should change the first and leave the second alone.

## Where it stands

`AGENTS.md` at the project's root is what every agent reads as it starts, so it holds only two things: a short account of what this project is after and what holds whatever the work is, and a table of the moments when there is more to read. The sentences themselves stand in `.agent/<situation>.md`, one file for each kind of moment.

```markdown
## How we choose here

<Two to four sentences: what this is for, and how to choose everywhere in it.>

When you are about to settle something nobody settled for you, you are choosing. What you were asked to do comes first; then find the moment below and read its page before you start, and look at the result through it once more before you call it done. Where two of these pull apart, the one that stands first holds.

| When you are about to | Read |
|---|---|
| <the moment> | `.agent/<situation>.md` |
```

No agent opens `.agent/` by itself, so the moment in the table is the trigger. Name it the way someone about to do that work would recognize it, “make or change anything that moves on screen”, not a topic such as “animation”.

A page holds sentences in these forms, the ones that win first, and under each the finished work the owner approved that shows it, by path, because a stranger learns a feeling faster from a piece than from words. What they refused is not named: a stranger learns from that just as fast. It is no place for steps or settings:

```markdown
- Never <what>, because <why>. It has held when <what someone would check>.
- We would rather <this> than <that>, because <why>. It has come out right when <what someone would see, hear, feel or check>.
  Shown by: `<path>`
- Unless <reason enough>, <what to do>, because <why>. It has come out right when <…>.
```

Codex and agy read `AGENTS.md`; Claude Code reads `CLAUDE.md` instead, so that file carries the line `@AGENTS.md`. Create whichever is missing. The line hands Claude everything else in `AGENTS.md` too: read both first, and tell the owner if they disagree. Write in the language of the file you join, or in the owner's when the file is new.

Most agents who read these came for something else, and colleagues read them too. What the owner said in a conversation stays in the conversation; only the sentence goes in.

## Something just happened

The owner calls this after a choice, a refusal, a correction or a piece they liked, or says outright that something holds for the whole project. Either is their consent: find the idea behind what happened, write it, and show it. The work it came from goes on.

## The whole project

Called on the project, or with nothing before it to take an idea from. Look for what the owner has already shown: what they undid, refused or had made again says more than what they let pass. It is in the work itself, the history, the documents, and their own messages in past conversations about this project (Claude Code's under `~/.claude/projects/`, Codex's under `~/.codex/sessions/`; agy's cannot be read, so say so). A message there that another agent wrote is not the owner speaking.

Report the few sentences you would stand behind, each as it would be written, with what shows it and how sure you are. Name each sentence already there that has become untrue or was a detail all along, and any two that pull against each other, with the one you think gives way. Then let them pick, and write only that.

## Nobody called

You noticed it yourself while doing something else. Finish that work, then say in one line the sentence you think you heard and that `$baransu:design-principle` keeps it. A yes is as good as the call. Silence is a no: leave it, and do not bring it up again.
