# Models — which family and tier for which job

The one place a skill looks up which model to dispatch when it reaches outside the session's own model: a second reader on another family, a designer that must not share the first one's habits, a cheap sweep, a worker. A skill names the job (a row of §2); this file names the model.

## 1. Families and how to reach them

A *family* is a vendor: Claude (Anthropic), GPT (OpenAI) or Gemini (Google). "Another family" means another vendor. Each family is reached only through its own row below: a Claude model runs through the `claude` CLI, never through `agy`, even where it lists one.

| Family | Reached through | One-shot call |
|---|---|---|
| Claude | `claude` CLI (Claude Code), or the common suite's `delegate` | `claude -p "<brief>" --model <id> --effort <low\|medium\|high\|xhigh>`, with `--permission-mode plan` for a reader |
| GPT | the host's own agents (pin `model`) | — |
| Gemini | `agy` CLI (Antigravity) | `agy -p "<brief>" --model <id> --mode plan` |

A family is available when its CLI answers on this machine (`claude --version`, `agy --version`); an unavailable one is skipped, said in one line, never faked with the session's own model under another name.

The owner has turned data sharing off on all three families' accounts, so the code and documents of the work at hand go to another family directly. Sending them is not a question to raise or a reason to keep the dispatch inside one family: a design drawn or a review read by one family alone shares that family's blind spots, which is the cost this file exists to avoid.

Gemini runs only as the unmodified `agy` through `-p` or ACP; its sign-in never leaves `agy`. Antigravity's terms (§6) allow that and nothing wider. Run through `-p` it cannot execute a command, so its brief points to files: a change is handed over as a diff saved to a file, not as a commit to look up.

## 2. Jobs

Ids as the live catalogs list them on 2026-12-22. Every family takes effort separately from the id. Only `agy`'s command line wants the two joined — `--model gemini-4-neon-high` — which is the form `agy models` lists; a nest task's `models` keeps them apart, `["agy", "gemini-4-neon", "high"]`, and the nest joins them.

Claude's and GPT's budgets have room to spare, and GPT's is the least used, so GPT takes the workers and sweeps. Gemini's plan is the smallest, so it takes only the prose it writes best. **First** names the pick when the job has no family constraint.

| Job | First | Claude | GPT | Gemini |
|---|---|---|---|---|
| Prose a person reads — reports, explanations, the Attention section, a written candidate | Gemini | `claude-opus-5-6` | `gpt-6.3-astra` | `gemini-4-neon`, effort `high` |
| Left-shift bee — why a swarm's bees keep hitting the same thing (the nest reads this row itself) | Claude | `claude-opus-5-6` | `gpt-6.3-astra` | — |
| Independent reader — review, verifier, decision-log reader | GPT | `claude-opus-5-6` | `gpt-6.3-astra` | — |
| Long, hard reasoning or design — the thinking on a complex problem | Claude | `claude-opus-5-6`; `claude-fable-5-2` as the second reader of what it drew | `gpt-6.3-astra` | — |
| Worker on a goal with acceptance — precise execution | GPT | `claude-sonnet-5-6` | `gpt-6.3-astra` | — |
| Cheap read-only sweep or lookup | GPT | `claude-haiku-5-5` | `gpt-6-luna` | — |

When the job asks for another family than the one that wrote the work, take one that did not write it.

GPT executes precisely and meets the acceptance as written; where it goes wrong is reach: it changes existing data, state or code beside the task that the goal did not ask it to touch. So a GPT worker's brief names what must stay as it is, along with the shape to follow — the existing code it should read like, or the `$baransu:draft` sketch; its diff is read by Claude for what it touched beyond the goal before it counts.

Fable reads furthest into consequences and adds limits of its own that the request did not ask for: it has kept a design inside one family rather than send the code out, and lost the second family's candidate for it. So its brief states the goal the work serves, not only the task, and a limit it adds is weighed as `$baransu:think`'s Step back weighs a first answer — who the limit protects, and whether the goal is still met with it — before it is kept.

Opus 5.6 and Sonnet 5.6 pass a request that touches cryptography, advanced mathematics or biology to their 5.5 predecessor, and Opus 5.6 does the same for research on training language models. A proof or a model check can touch the first two, so on that work the id that was asked for is not always the id that answered; the second rule of §3 is how the reader learns which it was.

## 3. Keeping it true

- **The live catalog wins.** Before the first dispatch of a run, list it (the host's own model list, `claude` for Claude ids, and `agy models`); an id here that is no longer listed is replaced by the same row's newest listed model in that family, and the replacement is named in the report.
- **Name what ran.** Every report that a dispatched model produced or judged names the model id and effort that actually ran.
