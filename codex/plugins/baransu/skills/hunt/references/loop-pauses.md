# loop-pauses — $baransu:hunt PAUSE classification

PAUSE classification for non-interactive drivers; semantics in `../../_shared/loop-contract.md` §2.

$baransu:hunt is loop=assisted: diagnosis advances automatically, but the fix itself
waits for the driver — the checkpoint rows below define exactly where.

| Interaction point | Class | Non-interactive default |
|---|---|---|
| The same mistake elsewhere — a match recorded as a question | Input | leave + annotate the match line 「此處採預設」 in the case file |
| The same mistake elsewhere — changing another feature, or an unrelated bug the search surfaced | **Authorization** | Never fix. List them in the case file, annotate that they await user approval |
| Bisect — repo has zero tags, known-good ref needed | Input | Pick the oldest commit touching the symptom file, label the choice 「此處採預設」 in the case file |
| The reporter's bounded command — waiting for its result | Input | Finish any remaining read-only checks; if none remain, say what is known, what is unknown and the one thing needed, and end with `LOOP_OUTCOME: no progress: reporter probe result required` |
| Loop-mode "report fix before applying" checkpoint | **Authorization** | Stop after root-cause confirmation: give the answer with the proposed diff and its commit message and end with `LOOP_OUTCOME: blocked（待人工核可修復）` per `../../_shared/loop-contract.md` |
| The hunt turned to `$baransu:hypothesis` and no one is there to confirm its rules | Input | `$baransu:hypothesis` goes on with the rules as written, checks both readings of every open question, and marks its report 未經確認 (`../../hypothesis/references/loop-pauses.md`); record 未經確認 beside each conjecture taken from its paths in the case file, and name the unconfirmed rules in the report |
