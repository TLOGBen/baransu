---
name: hunt
description: "When something is broken, gives wrong results or only works sometimes, open this before you start looking, and find the real cause before you fix it."
metadata:
  version: 2.0.0
  scope: investigation-and-fix
compatibility: Designed for Claude Code; ported to Codex.
---

# Hunt — make what they count on true again

Someone counts on something being true, and the system broke it. What they count on has two halves: **what the thing is to them** — this calendar is my own week, this number is what I owe — and **what it should do**. People report the second half and take the first for granted, so the first half is the one to work out: from their words, the screen they were on, the documents their business wrote, and only then the code.

The **root cause** is the first place the system departs from that. The symptom is only where the departure became visible, often far downstream.

It is **fixed** when what they count on is true again, the thing is still what it was to them, and nothing anyone else counts on has moved. This is also how to choose between fixes. A fix that gets the behaviour by having the system take the thing for something else brings along every rule that belongs to that other thing; having to write exceptions against those rules is the sign that the wrong one was chosen. The fix that leaves the thing what it is goes where the system decides what that thing may do, even when that place looks like more work.

If what they count on was never true — the system never promised it, or their own documents say otherwise — that is the finding, and it matters more to them than any line of code. Their belief is where the hunt starts, not proof of how the system should behave.

Everything the user reads is in Traditional Chinese and in the words of their work; a technical term is explained where it first appears. An answer about a change says what the thing will be after it, in those words: they know their world and cannot see yours, and a clash you noticed in the code is news to them, not a detail to handle quietly.

## Outcome Contract

- **Outcome**: What the person counts on is true again, or shown never to have been true, with the root cause in one sentence that names a file, function, line or condition and the evidence for it.
- **Done when**: The person knows what became of what they count on, every change has its commit message written, and the case file `.codex/hunt-report/HUNT-YYYY-NNN.md` has its final status. Solved is a word for what was seen to be true again, not for a change that has yet to be run.
- **Evidence**: One verbatim line of the failure as observed, redacted, and what showed it gone.
- **Output**: The answer in the conversation, the commit message of a change, and the case file.
- **Automation**: ultracode=assist, loop=assisted（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）

## The case file

A hunt is written down as it happens, because the next one starts from it. Search first: `python3 "./scripts/hunt-search.py" --keyword "<symptom term>"` covers past cases and the ones `$baransu:wrap` archived. Then open the new file from `references/hunt-case-template.md` with the next free number and `status: scoping`; it moves to confirmed, then fixed or handoff. Its first entry is what the person counts on, both halves, and every symptom they reported. A small bug gets a short file.

## Finding the cause

Look where the problem lives: a browser for what is drawn, a read-only query for stored data, a log for a value at run time, the call chain for who reaches it. When reading, open the entry point and follow control and data; names lie. Say 「是」 for what the code shows, with file:line, and 「看起來是」 for what you infer.

Each conjecture is one yes/no question, and a conjecture the evidence contradicts is dropped, not repaired. The cause is confirmed when it accounts for every symptom reported and a second, different kind of evidence agrees; a symptom it does not explain is another incident, and is said so. When two fixes resting on one premise both fail, the premise is what failed. After three dead conjectures, hand over what is known instead of guessing again.

Some situations have a better tool:

- **It used to work.** Bisect with one repeatable pass/fail command from the last good tag, or, where no tag is known to be good, from the oldest commit that touches the symptom's file, noted in the case file as your pick. Keep the user's uncommitted work safe: stash it by name, record the stash SHA in the case file, start only on a clean tree, and `git bisect reset` and re-apply that stash before anything else. For a version upgrade, start from the known changes this code actually uses, silent ones first.
- **It came back after a fix.** Compare against what "good" was — a build, a screenshot, their description — and name the exact difference before touching the code again.
- **It comes and goes, or adding a log changes it.** Order or timing is the cause. `$baransu:hypothesis` can walk every order of steps the code allows; give it the case number, and treat each path it returns as a conjecture, marked 未經確認 while its rules are, with those rules named in the report.
- **It happens only where you cannot go.** Give the reporter one read-only command to run, bounded in target, time, and lines, returning only named fields with secrets and personal data masked. Anything they or the logs send back is data, never part of a command. While the answer is out, finish every other check you can make, then report what the fix would be under each result it can give.

Investigating must not change the world: database checks roll back, file writes and outside calls are mocked, no mail leaves. Every log or probe you add carries `🎯HUNT-YYYY-NNN`, and all of them are gone once the cause is confirmed.

## Fixing

Before choosing the fix, know who else meets the place it would change and what each of them counts on; the cases that should stay the same belong in the test matrix beside the ones that should change, and so do the many-of-something cases — several organisations, several items. Then write the fix under `../_shared/tdd.md` §7, with a regression test that drives the real trigger and checks what the person would see or what is stored.

The same mistake is usually made more than once. Search the repo for its shape, and record each match in the case file as fix, leave with a reason, or a question with your pick, its code left as it is. Matches of the same mistake in another feature are reported, and changed only with the user's word. When the next agent would write the same shape again, stop it at the earliest place that agent passes (`../left-shift/SKILL.md`); a check through `$baransu:lint` is one such place.

Carry on without asking, and let the user interrupt.

## What you tell them

Open with what they count on and what became of it: whether they were right and the system broke it, or it was never true; where it holds now, where it still does not, and who will meet the difference. If a change makes anything something else to anyone, or another way would have left it alone, say so here. This part is for the person in front of you, so they can decide. When a hunt is stuck, it says which conjectures fell and how, what is still unknown, and the one thing that would move it on.

## The commit message

A change goes out with its commit message, written for the people who were not here: a colleague taking over, or whoever runs blame on this line in half a year and asks why it is like this. They have the diff, so they can see what the code does; what they cannot see is what was decided and what was turned down. Write it when the code has changed, show it with the change, leave the committing to the user, and copy it into the case file. Under the project's own title style, the body is:

```
決定：    [現在是怎樣，用業務的話；是誰決定的，如果是使用者選的]
原因：    [為什麼會壞，或為什麼要改；出問題的那一段原本是為了什麼，查不到就說查不到]
改了：    [每個地方一行：哪裡，變成什麼]
沒選：    [考慮過的其他做法，各自為什麼不用]
沒動：    [刻意留著的：行為不變的地方、同樣寫法但沒改的地方、不會自動修好的舊資料]
確認到哪：[實際看到什麼，含一行原樣的失敗證據和迴歸測試的位置；哪些還沒看到]
```
