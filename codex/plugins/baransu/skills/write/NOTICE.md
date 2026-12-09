# Third-party notice — $baransu:write

Part of `$baransu:write` is adapted from the `unslop` skill in Cursor's pstack plugin ([cursor/plugins](https://github.com/cursor/plugins), `pstack/skills/unslop/`, retrieved 2026-10-17), by Lauren Tan, under the MIT License reproduced below.

What was adapted, in this skill's own words: the "say what it does, not how it feels" test in SKILL.md's Direct language section; the shared principles S1–S5 in `references/writing-principles.md` (chatbot framing, vague attribution, hedge stacking, format tells, over-compression), each given a Traditional Chinese counterpart; the en principles 7–10 (AI lexicon, hollow tails and signposts, rule of three, format tells) and the metaphor-noun note under en principle 1. Not adopted: unslop's ban on parentheses and hyphens as dash substitutes (en rule 8 already sets the dash policy) and its numbered rule ids (`$baransu:write` tags rules by name). The rest of `$baransu:write` is baransu's own. No upstream file is copied.

`references/technical-writing.md` is adapted from the `technical-writing` skill in the same plugin (`pstack/skills/technical-writing/`, as of commit `2f87c85`, 2026-11-16), by the same author, under the same license. What was kept, in this skill's own words: the first-read aim, the four Diátaxis modes with one mode per document, the Google developer style sentence rules, the STE one-thought and length limits, the Global English rules, true counts with the command that regenerates them, and the PR body as a one-minute briefing. What changed: the rules are given for Traditional Chinese as well as English (Global English stays English-only), unslop is replaced by `writing-principles.md`, the tab-indentation rule is dropped, and a commit-message section was added for `$baransu:wrap`, subordinate to the repo's own format.

The shared principles S6–S9 in `references/writing-principles.md` (a claim instead of a subject, the reader and the gap, the because / although / so test between two sentences, and rewriting as reorganising) restate ideas from Addy Osmani's article "Good writing, with or without an agent" (https://x.com/addyosmani/article/2130198795678015606, read 2026-12-09) in this skill's own words; no text of the article is reproduced. Not adopted: its paste-into-another-article test, which the Direct language section already covers, its cover-the-next-paragraph test, and the Pangram step.

```
MIT License

Copyright (c) 2026 Lauren Tan

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
