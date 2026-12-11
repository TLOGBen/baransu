# Models — which family and tier for which job

The one place a skill looks up which model to dispatch when it reaches outside the session's own model: a second reader on another family, a designer that must not share the first one's habits, a cheap sweep, a worker. A skill names the job (a row of §2); this file names the model.

## 1. Families and how to reach them

A *family* is a vendor: Claude (Anthropic), GPT (OpenAI) or Gemini (Google). "Another family" means another vendor. Each family is reached only through its own row below: a Claude model runs as the host's own agent, never through `codex` or `agy`, even where they list one.

| Family | Reached through | One-shot call |
|---|---|---|
| Claude | the host's own agents (pin `model`) | — |
| GPT | `codex` CLI, or the common suite's `delegate` | `codex exec -m <id> -c model_reasoning_effort=<low\|medium\|high\|xhigh> -s read-only "<brief>"` (`-s workspace-write` for a worker) |
| Gemini | `agy` CLI (Antigravity) | `agy -p "<brief>" --model <id> --mode plan` |

A family is available when its CLI answers on this machine (`codex --version`, `agy --version`); an unavailable one is skipped, said in one line, never faked with the session's own model under another name.

Gemini runs only as the unmodified `agy` through `-p` or ACP; its sign-in never leaves `agy`. Antigravity's terms (§6) allow that and nothing wider.

## 2. Jobs

Ids as the live catalogs list them on 2026-12-04. Every family takes effort separately from the id. Only `agy`'s command line wants the two joined — `--model gemini-4-neon-high` — which is the form `agy models` lists; a nest task's `models` keeps them apart, `["agy", "gemini-4-neon", "high"]`, and the nest joins them.

Claude's and GPT's budgets have room to spare, and GPT's is the least used, so GPT takes the workers and sweeps. Gemini's plan is the smallest, so it takes only the prose it writes best. **First** names the pick when the job has no family constraint.

| Job | First | Claude | GPT | Gemini |
|---|---|---|---|---|
| Prose a person reads — reports, explanations, the Attention section, a written candidate | Gemini | `claude-opus-5-5` | `gpt-6.2-astra` | `gemini-4-neon`, effort `high` |
| Independent reader — review, verifier, decision-log reader | GPT | `claude-opus-5-5` | `gpt-6.2-astra` | — |
| Long, hard reasoning or design — the thinking on a complex problem | Claude | `claude-opus-5-5`, or `claude-fable-5-2` | `gpt-6.2-astra` | — |
| Worker on a goal with acceptance — precise execution | GPT | `claude-sonnet-5-5` | `gpt-6.2-sol`; `gpt-6.2-astra` when the task is hard | — |
| Cheap read-only sweep or lookup | GPT | `claude-haiku-5-5` | `gpt-6-luna` | — |

When the job asks for another family than the one that wrote the work, take one that did not write it.

GPT executes precisely but writes code that reads poorly and guards against cases that cannot happen. So a GPT worker's brief names the shape to follow — the existing code it should read like, or the `/draft` sketch — and says that a check beyond the acceptance is not wanted; its diff is read by Claude for shape and needless guards before it counts.

## 3. Keeping it true

- **The live catalog wins.** Before the first dispatch of a run, list it (`codex debug models`, `agy models`, and the host's own model list); an id here that is no longer listed is replaced by the same row's newest listed model in that family, and the replacement is named in the report.
- **Name what ran.** Every report that a dispatched model produced or judged names the model id and effort that actually ran.
