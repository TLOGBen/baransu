---
name: principle
compatibility: Designed for Claude Code; ported to Codex.
description: "When the user picks, refuses or corrects something for a reason that would hold across this whole project, or wants agents to know what they are after here, open this before you write a rule or a check: talk until the goal behind it is clear, then leave the next agent a way to reach it without them."
---

# principle — where we are going, how we choose on the way, how we know

What an owner is after decides the work, and it lives in one head. Every agent who comes aboard is new. It never heard what was said to the last one, and it settles a hundred small things a day without noticing that any of them was a question.

A ship sent out alone needs three things from whoever sends her. Where she is bound: that is the goal. How to choose when wind and water pull apart: that is principle. How to tell where she is: that is verification. The goal is what the voyage is for, and the other two serve it. There are rocks she must never touch and there is always a better way to sail, and both matter only because there is somewhere to get to. Without a goal a principle is a habit, and a check stands guard over something nobody wanted.

So there are two questions, and the first is not yours to answer alone. Where do they want to get? And with them not there, what will tell the next stranger whether it is getting there?

## Outcome Contract

- **Outcome**: The owner recognizes their goal in what you said, and a stranger can reach for it here without them.
- **Done when**: They have said that it is theirs; what must never happen is stopped by something you have seen stop it; an agent can find out for itself how near the goal it is; and what neither of those can carry stands in a few words where every agent reads them, which you have seen make a stranger do better; or you have said what is still a guess.
- **Evidence**: What they said, refused, undid or went to look at; the verification, seen catching what is wrong and passing what is right; and the words, by what strangers made with them and without.
- **Output**: In Traditional Chinese: first the talk; afterwards the goal, how to choose on the way, how it is known, and how good it is so far.
- **Automation**: ultracode=neutral, loop=not-drivable（what is wanted is one person's to say）
- **Telemetry**: on invocation, append one selection record per `../_shared/selection-telemetry.md`.

## Where do you want to get?

People seldom know what they want until they meet something that is not it. That is why this mostly begins with something that just happened, and why what happened is the way in and not the subject. A wrong number on a screen may be about a customer who installs a thing once and never has to ask. Listen for that. When there is only an idea in the air and nothing to meet yet, `$baransu:try-it` makes something to meet.

Say back the goal you heard, as the one it is for would see it on the day it came out right, and what you think gives way for it. Say which part you made up, the reason most of all, since they hardly ever give one. Hear, too, whether they are telling you of something that must never happen or of something that should keep getting better. It is often both in one breath, and later they ask for different things. Then lean on it. Carry it to a place where it costs something else they love, and ask whether they would still hold on. What they answer there tells you more than their agreeing did, and usually changes what you heard.

It is found when they recognize it, not when you have argued it well. Until then you hold a guess: with them there, keep talking; without them, go by it and call it one.

Two who drift off together feel no drift. The water around them is as still as if they lay at anchor, and the further out they are, the surer they sound to each other. Nothing inside the talk can tell you, and nothing inside it can tell them. So hold even the words you both love as the last thing that was said, and not as the thing itself. What happened at the beginning was there before either of you spoke, and it has not moved.

`$baransu:think` is how the owner climbs up to look, whenever they choose to. When they do, do not defend the place you had reached. Come up with empty hands, and let what is seen from there be the first thing you know.

## What will tell the next stranger?

This one is yours. They have said where they want to get, and which rope you pull is nothing to ask them about.

Most of the way a stranger goes right with nothing from you, and further every year. Leave that part alone, since telling an agent what it would have done anyway only makes it read more and heed less. What is left is yours: where it went wrong and never knew, where it stopped because the work looked done, with the goal still a long way off. At each of those places find what would tell it. A machine that looks tells everyone the same and costs nothing until it is asked: something this project already runs, a type, a linter, `$baransu:lint`, a test where the thing has to be run to be seen. Next best is work laid out so that it comes right by itself, and `$baransu:left-shift` knows how. Words come last. Every agent pays to read them and each takes them its own way, so they are for what only a mind can carry: how to think, what is beautiful, roughly which way.

For what must never happen, it has to stop her. Run something into it and see it hold, then see good work pass. It speaks only to the one who touches it, and says why and which way instead. One that can be slipped round is worse than none, because nobody watches the water there any more.

For what should keep getting better, stopping is no help; she needs to see. Give the stranger something it can do for itself, as often as it likes, that shows how far there is to go: use the thing the way the one it is for will use it, take the measure in bad weather too, lay the new piece beside the one the owner loved. Then it can go on alone until it is there. Without that it stops when it runs out of ideas, and calls that done.

Words have to be seen working too, and they fool you more easily than a check does, because you already know what they mean. Take the work back to where it went wrong and have strangers do it over, some with the words and some without, and not all of them of your own make, since the next one may not be; `$baransu:try-it` knows how. Keep only what made the difference. The owner need not wait for that, only know that until then it is a guess. A plain setting, do this or do not, leaves nothing to choose and needs no trial.

Find out where you are before you say where to go. And what is learned on the way comes back, or the next stranger has to learn it again. Whoever has measured that it got further moves the mark. What the goal is, and what is loved, stay the owner's to say; and whenever they are truly satisfied, that is where the next stranger starts from: nothing sinks below it again, and the goal is as far ahead as it was. That is how a project comes to know its owner better with use.

Taste cannot be measured. Put a check on it and what you get is work that passes the check. What tells a stranger there is the finished piece, and a few words beside it.

## The few words

One page for each kind of work, `.agent/<situation>.md`, with the goal first, because the rest is read by its light:

```markdown
Goal: <what it is when it has come out right, as the one it is for would see it>.

- Never <what>, because <why>.
- We would rather <this> than <that>, because <why>.

To see where you are: <the command to run, the way to use it, the piece to lay beside it>.
So far: <how good the best one is: a number, or finished work the owner loved, by path>.
Measured it further? Write that above.
```

Write down only what would still be true if every file were rewritten and every tool replaced; anything less grows old and then leads strangers wrong in the owner's name. What just happened mostly makes words that already stand truer, and seldom needs its own. What something else has come to carry leaves the page, and so does what a stranger now does well unasked. What the owner refused is not shown, because a stranger learns from that just as fast.

Codex and agy read `AGENTS.md` as they start, and Claude Code reads `CLAUDE.md`, which therefore carries the line `@AGENTS.md`. None of them opens `.agent/` by itself, so `AGENTS.md` says what the project is for and names the moment that leads to each page:

```markdown
## Where we are going, and how we choose

<Two to four sentences: what this is for, and what gives way to what everywhere in it.>

When you settle something nobody settled for you, you are choosing. What you were asked to do comes first; then read the page for what you are about to do, before you start, and see where you are once more before you call it done. Where two lines pull apart, the one that stands first wins.

| When you are about to | Read |
|---|---|
| <the moment, as someone about to do it would recognize it> | `.agent/<situation>.md` |
```

Agents are who these are for, so English will do; what they say is told to the owner in Traditional Chinese. What was said in the talk stays there.

## The whole project at once

The owner has been showing what they are after all along: in what they undid, refused and had made again, more than in what they let pass. It is in the work, its history, and their own messages in past conversations here (`~/.claude/projects/`, `~/.codex/sessions/`; agy's cannot be read, so say so). Bring the few goals you would stand behind, what shows each, and how a stranger could tell today whether it is getting there. Bring also what has gone old. Then the talk begins.

## When nobody asked

You may hear it while doing something else. Finish that, then say in one line what you think you heard and that `$baransu:principle` is where it is settled. Silence is a no.
