---
name: learn
description: "When you want to look into a topic or want notes on it, on an article or on a pile of links, open this before you start, and digest and compare the sources."
compatibility: Designed for Claude Code; ported to Codex.
metadata:
  version: 0.1.0-codex
---

This skill takes any content source and produces structured learning output via a five-stage pipeline: Collect → Digest → Outline → Fill In → Refine.

**User-facing language**: 繁體中文. All output shown to the user (stage notices, progress, completion reports, error messages) must be in Traditional Chinese.

## Outcome Contract

- **Outcome**: Collected sources are scored, filtered, and turned into a structured learning output for the topic.
- **Done when**: `--brief` path — `.codex/learn/briefs/{$BRIEF_SLUG}.md` exists with the five-column body per Stage 2 §4; full path — `.codex/learn/digests/{$DIGEST_SLUG}.md` exists with the Stage 5 §5 frontmatter schema and the refined body, whose body ends with the 批判層 block containing all four sections（來源矛盾點 / 缺少資訊與盲點 / 各來源信度評分 / 建議後續調查角度）.
- **Evidence**: The 繁中 completion notice naming the written file path; the file's frontmatter lists every surviving `$FILTERED_SOURCES` entry (and, for digests, `phases_completed`).
- **Output**: A brief under `.codex/learn/briefs/` or a digest under `.codex/learn/digests/`.
- **Automation**: ultracode=overlap, loop=drivable（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）

## Stage 0 — Environment Self-Check

`$baransu:learn` never invokes markitdown itself, so it runs no python/markitdown probe here. Environment checks are conditional on the route: URL and `--topic` inputs go through `$baransu:read`, whose own Stage 0 performs the python3 + markitdown check and dependency install — do not duplicate that check in this skill. The only python script `$baransu:learn` runs directly is the §3.5 academic lane's `search-papers.py`, which is guarded by the lane-local python3 precondition in Stage 1 §3.5.

### Orchestration interface (dual-mode)

When — and only when — the run is Workflow-driven or a system-reminder confirms
ultracode, read `references/orchestration-interface.md` at Stage 0 and apply its
adapter contract; on the default interactive path, skip the read and write no
mode record — no record means the current (four-lane fan-out) adapter. Detection
is explicit system-reminder confirmation only, never inferred. On the Workflow
path, pin the mode at Stage 0, never switch adapters mid-run, and re-apply the
contract whenever §3.5 fan-out fires. Both adapters return the identical
candidate-pool `{url, path|null, lane}` shape; the depth invariant is restated per adapter.

## Stage 1 — Collect

Parse the argument(s) passed to `$baransu:learn`. Build a source list `$SOURCES` (ordered list of `.codex/read/material/{slug}/index.md` paths) to pass to Stage 2.

Route each argument as follows (check in order per argument):

### 1. URL input (`http://` or `https://` prefix)

Call `$baransu:read --save <url>` for each URL sequentially — `$baransu:read` keeps nothing on disk without `--save`, and this pipeline needs the saved material. After `$baransu:read` completes, the material is available at `.codex/read/material/{slug}/index.md` where `{slug}` is the slug assigned by `$baransu:read`. Append that path to `$SOURCES`.

Process multiple URLs one at a time, not in parallel.

### 2. `--topic "keyword"`

A bare topic that asks for papers specifically（「找論文」「paper」「學術上怎麼說」）takes this route as if `--topic` were given, per `../_shared/auto-flags.md`.

Call `$baransu:read --save --topic "keyword"`. `$baransu:read` takes the first-ranked paper and lists the others: pass both on to the user as `$baransu:read` words them, and append the resulting `.codex/read/material/{slug}/index.md` path to `$SOURCES`.

### 3. Slug input (no `http://`, `https://`, `./`, `/`, `*`, `?` prefix and no `--` prefix)

Do NOT call `$baransu:read`. Read `.codex/read/material/{slug}/index.md` directly.

If the file exists: append `.codex/read/material/{slug}/index.md` to `$SOURCES`.

If the file does not exist: do NOT stop. **Fall through to §3.5 — Bare Topic fan-out fallback** (the input is treated as a bare topic, not a slug typo).

### 3.5. Bare Topic — fan-out fallback

Triggered when §3 matches the syntactic shape of a slug but `.codex/read/material/{slug}/index.md` does not exist. The input is interpreted as a research topic; `$baransu:learn` runs an automatic fan-out across four search lanes.

**Lanes** (parallel where possible):

| Lane | Underlying tool | Adapter thinness | Cite path (if thick) |
|------|-----------------|------------------|----------------------|
| `academic` | `../read/scripts/search-papers.py` | Thin (invoke + normalize) | — |
| `web` | search the web tool | Thin (invoke + normalize) | — |
| `gh` | `gh search repos` | **Thick** — before running the gh lane, read `../read/references/acquisition/gh-search.md` §Search Command; reuse its escape rule (single-quote form + `'\''` escape) by **anchor cite**, never fork the literal text. The bare `{topic}` from §3.5 invocation IS the user-supplied keyword for §Search Command Step 1; apply Step 1 escape verbatim before substitution. | `../read/references/acquisition/gh-search.md §Search Command`, §Failure Modes |
| `x` | Chrome MCP via `../read/references/acquisition/web-dynamic.md` §Chrome MCP Path | **Thick** — before running the x lane, read both `../read/references/acquisition/x-search.md` and `../read/references/acquisition/web-dynamic.md`; reuse the 5-rule schema-level health check from x-search.md §Schema-level Health Check and the candidate regex from §Candidate Extraction by **anchor cite**, never fork. | `../read/references/acquisition/x-search.md §Search Phase`, §Schema-level Health Check, §Candidate Extraction |

**Academic lane precondition**: before invoking `search-papers.py`, run `python3 --version 2>/dev/null`. If it fails, map the lane to `academic: failed (cli_missing)` and continue — the soft-failure invariant below applies; do not stop the run.

**Lane fail-mode mapping (Theme A)**: All four lanes invoke their underlying tools directly (not via `$baransu:read --{lane}`); each ref's Failure Modes / Health Check / No Results sections are reused as **lane-status mapping rules**, not as `$baransu:learn`-level stops. Specifically: any condition that the ref says "stop" maps to `{lane}: failed (...)` or `{lane}: 0 hits (no results)` per the three-state surface below; `$baransu:learn` never propagates the lane's stop verb.

**Parallelism model**:
- The three single-call lanes (`academic`, `web`, `gh`) launch in fan-out turn 1 as a batch tool-call set together with the X lane's `tabs_create_mcp` first step.
- X lane proceeds in turn 2 (`navigate` to `https://x.com/search?q={url-encoded-topic}`) and turn 3 (`get_page_text` + schema check + candidate regex extract).
- Other 3 lanes return candidates in turn 1; X lane returns in turn 3. Accept the +3 turn startup delay for X — do not spawn sub-agents to flatten it.

**Per-lane timeout** (binding — a lane that exceeds its value maps to `{lane}: failed (timeout)` on the three-state status surface below):
- `academic`: 60s (search-papers.py latency)
- `web`: 30s
- `gh`: 30s
- `x`: 45s (Chrome MCP 4-step sequence)

**Soft-failure invariant**:
- Any single lane failure (timeout / API error / 0 results / schema-check fail / Chrome unavailable) does NOT stop the other lanes.
- At least 1 lane returning ≥1 candidate is sufficient to continue to Stage 2.
- All four lanes failing → first emit the per-lane status surface (the three-state lines below) so the user sees which lanes were `0 hits (no results)` vs `failed (timeout|api_error|...)`, then output 「所有 lane 均無結果，請嘗試其他關鍵字或手動跑 $baransu:read --save」 and stop. The aggregate message must not replace the per-lane breakdown — both appear, in that order.
- (intentional divergence from `$baransu:read`, which stops on any failure)

**Lane status surface** (one line per lane, three states):
- `{lane}: N hits` (success with N candidates)
- `{lane}: 0 hits (no results)` (lane ran successfully but returned empty)
- `{lane}: failed (timeout|api_error|chrome_unavailable|schema_check_fail|cli_missing)` (transient or environmental failure)

**Candidate pool merging**:
- Each lane's candidates are written into `$SOURCES` as `{url, path|null, lane}` tuples (the `lane` field carries `academic|web|gh|x`; `path` is `null` until the capture step below fills it; for inputs from §1/§2/§3, the `lane` field is `null` and `path` is already resolved).
- Deduplicate across lanes by the candidate's `url` field, exact-string equality (no fuzzy normalization; trailing slash / query string differences are kept distinct, and Stage 2 will surface them).

**Capture step (main flow, after merging, before Stage 2)**: the MAIN flow — never the lanes themselves — routes each surviving candidate URL through the Stage 1 §1 `$baransu:read --save` route to produce `.codex/read/material/{slug}/index.md`, filling the tuple's `path` field. Only those captured paths enter Stage 2 scoring. A candidate whose capture fails is dropped from `$SOURCES` with a one-line 繁中 notice naming the URL.

**Disambiguation note** (slug vs topic):
- `$baransu:learn react` (single word, slug shape, slug-file exists) → §3 reads existing material.
- `$baransu:learn react` (slug-file does NOT exist) → §3.5 fan-out on topic "react".
- `$baransu:learn react hooks` (multi-arg, slug shape per arg) → handled by §4 mixed input rule: each argument is processed individually. `react` → §3 → fan-out (if missing); `hooks` → §3 → fan-out (if missing). To search a multi-word topic explicitly as one query, use `$baransu:learn --topic "react hooks"`. The §4 reading is authoritative; multi-word bare input is NOT auto-joined into a single fan-out topic.
- `$baransu:learn ./typo.md` (path prefix `./`) → fails §3 explicitly; behaviour outside the slug branch — currently no §1/§2 routing for local paths in `$baransu:learn`. Treat as user error: output 「未識別輸入：{input}」 and skip that argument as §4 says. Do NOT fall through to §3.5 for inputs with explicit path prefixes.
- `$baransu:learn` (no argument) or `$baransu:learn ""` (empty string argument) → output 「請提供 URL、--topic 「關鍵字」或 slug」 and stop. Do NOT enter §3.5 fan-out with an empty topic (would trigger four no-op searches).
- `$baransu:learn --brief slug-not-found` → §3 falls through to §3.5 fan-out using slug as topic; the `--brief` flag is honored at Stage 2's stop path regardless of how Stage 1 resolved sources (i.e. brief output is generated from fan-out's filtered candidates).
- `$baransu:learn --brief` (flag only, no topic) → output 「請提供 URL、--topic 「關鍵字」或 slug」 and stop. Same as no-argument case.

### 4. Mixed input (multiple arguments of different types)

Process each argument sequentially using the rules above (URL → --topic → slug → §3.5 fan-out). Each resolved argument appends its material paths (with `lane` tuples) to `$SOURCES`.

An argument that fails after fallback (e.g. fan-out also returns nothing) is named in one line with its reason, and the others go on; stop only when no argument produced a source.

### Source list handoff

After all arguments have been processed and `$SOURCES` is complete, output a brief 繁中 progress notice listing the number of sources collected (e.g. 「已收集 N 筆資料，開始消化…」). The `$SOURCES` list is passed as input to Stage 2 — Digest.

## Stage 2 — Digest

Receives `$SOURCES` from Stage 1. Scores each source on three criteria, shows the scores, then either produces the `--brief` output (stop path) or hands off to Stage 3.

### 1. Resolve research topic (`$TOPIC`)

The topic string is needed for the brief filename (slug) and YAML frontmatter.

- If the original invocation included `--topic "keyword"`: set `$TOPIC` to that keyword.
- If Stage 1 entered §3.5 fan-out: set `$TOPIC` to the bare input that seeded the fan-out.
- Otherwise (URL-only or slug-only input): name the topic from the request, or else from what the sources' titles have in common, and say it: 「此處採預設：研究主題取「{$TOPIC}」」

### 2. Score each source

For each entry in `$SOURCES`, read its `index.md` and evaluate it on three criteria. Each criterion is scored independently on a 1–5 scale by reading the source's `index.md`; assign the level whose anchor signal is the highest one observable in the text (when the signal sits between two adjacent anchors, assign the even level between them (2 or 4); assign 1/3/5 only when the anchor itself is matched).

| Criterion | Meaning |
|------|------|
| 多情境適用性 | Can this source's viewpoint / findings be applied across multiple scenarios or domains? |
| 預測力 | Does this source offer verifiable predictions or actionable causal inferences? |
| 通用性 | Are this source's conclusions stable across time and across populations? |

**Anchor scale — 多情境適用性** (1–5; level = highest observable signal in `index.md`):
- 1 = applies to a single named case only.
- 3 = generalizes to one adjacent domain.
- 5 = states a domain-independent mechanism with ≥2 distinct example domains in the text.
- (2 and 4 = between the adjacent anchors above.)

**Anchor scale — 預測力** (1–5; level = highest observable signal in `index.md`):
- 1 = no claims.
- 3 = qualitative directional claim.
- 5 = quantified/falsifiable prediction with stated conditions.
- (2 and 4 = between the adjacent anchors above.)

**Anchor scale — 通用性** (1–5; level = highest observable signal in `index.md`):
- 1 = single-population snapshot.
- 3 = holds across one stated boundary.
- 5 = replicated across time and population in the source.
- (2 and 4 = between the adjacent anchors above.)

### 3. Show the scoring table

Display the scoring results in a 繁中 table.

**Layout rule**: count distinct **non-null** `lane` values in `$SOURCES`.
- 0 distinct (all sources have `lane=null`, i.e. URL/slug-only inputs from §1/§2/§3): combined form, no lane attribution needed.
- ≥1 distinct (any source has non-null `lane`, even if only one lane survived a fan-out): **lane-grouped form**. Each non-null lane gets its own sub-table; sources with `lane=null` group under a `## direct` heading. This preserves fan-out provenance even when the user-facing pool is small.

Read `references/scoring-tables.md` before rendering the table and render the chosen template exactly as written there: use the lane-grouped form when fan-out was triggered, the combined form otherwise (the two forms are mutually exclusive per run).

Each per-lane sub-table caps at the lane's hit count (no further truncation). Scoring uses the per-criterion anchor scales in §2.

`$FILTERED_SOURCES` is every scored source, less any the user has already said to drop; go on in the same turn. With none left, say 「沒有留下可用的來源，請補充」 and stop. A source they drop later leaves the note the next time it is written.

### 4. `--brief` path (stop path)

If the original invocation included the `--brief` flag, or it turned on per `../_shared/auto-flags.md` — another skill called `$baransu:learn` for material, or the request asks for a quick read rather than a note to keep（「先大概看一下」「簡單整理就好」）:

**a. Format authority.**

The authoritative format contract is inline in this section: the five-column structure, order, and names (step c), the column (d) credibility anchor scale (step c), the YAML frontmatter fields (step d), and the same-slug `.bak` rule (step d). Do not deviate from it. `references/brief-format.md` holds worked example placeholders for each column — consult it only when an example is needed.

**b. Generate slug for output filename.**

Derive `$BRIEF_SLUG` from `$TOPIC`:
- Lowercase all characters
- Drop all non-ASCII characters (never transliterate — transliteration is nondeterministic across runs, and the Done-when path plus the step d same-slug `.bak` rule both key on the exact filename, so a re-run would fork a second file instead of versioning the first)
- Replace spaces and special characters with hyphens
- Strip leading/trailing hyphens
- Truncate to 60 characters
- If the result is empty, apply this same derivation to an English rendering of the topic taken from the source slugs and URL keywords; if that is empty too, use `learn-{YYYYMMDD-HHMMSS}`. Say the slug taken: 「此處採預設：檔名取 {slug}」

Example: `$TOPIC = "小樣本場景的泛化策略"` → dropping non-ASCII leaves an empty string → the sources are `few-shot-survey` and `generalization-in-few-shot` → `$BRIEF_SLUG = "few-shot-generalization"`. Before deriving one, look for a file already written for this same `topic` and reuse its slug, so a re-run versions the first file instead of forking a second.

**c. Produce the five-column brief body.**

Using only `$FILTERED_SOURCES`, populate each of the five columns:
- (a) 核心主張列表
- (b) 來源矛盾點
- (c) 缺少資訊/盲點
- (d) 各來源信度評分 — credibility score (1–5) per source, assigned from the observable-signal anchor scale below by reading the source's `index.md` (level = highest observable signal present; when the signal sits between two adjacent anchors, assign the even level between them (2 or 4); assign 1/3/5 only when the anchor itself is matched):
  - 1 = anonymous or no identifiable author and no publication date.
  - 3 = named author with one corroborating reference cited.
  - 5 = peer-reviewed, or ≥2 independent corroborating sources cited.
  - (2 and 4 = between the adjacent anchors above.)
- (e) 建議 $baransu:think 入場角度

**d. Write the output file.**

Write to `.codex/learn/briefs/{$BRIEF_SLUG}.md`. If a file with the same slug already exists at the target path, first rename it to `{$BRIEF_SLUG}.{existing created_at ISO timestamp}.bak` in the same directory, then write the new file.

File structure (YAML frontmatter followed by the five-column body):

```yaml
---
topic: "{$TOPIC}"
sources:
  - slug: "{slug}"
    url: "{原始 URL}"
created_at: "{ISO 8601 timestamp}"
type: "brief"
---
```

Followed by the five-column Markdown body defined in step c.

**e. Print completion message and stop.**

Output (繁中):
「brief 已儲存至 .codex/learn/briefs/{$BRIEF_SLUG}.md」
「想讓我帶你讀懂這份筆記：$baransu:teach-me .codex/learn/briefs/{$BRIEF_SLUG}.md」
Then each 「此處採預設」 of the run, one line each, with how to change it.

Stage 2 returns here. Do NOT continue to Stage 3, Stage 4, or Stage 5.

### 5. Handoff to Stage 3 (non-`--brief` path only)

If `--brief` was NOT set, pass `$FILTERED_SOURCES` and `$TOPIC` to Stage 3 — Outline.

## Stage 3 — Outline

Receives `$FILTERED_SOURCES` and `$TOPIC` from Stage 2. Builds a structured outline grounded entirely in the filtered sources.

### 1. Extract outline from filtered sources

Read each file in `$FILTERED_SOURCES`. Identify the main claims, findings, arguments, and structural units that together cover the topic.

Organize these into a hierarchical outline (sections and sub-points). Each bullet or point in the outline **must** be followed by a `[source: {slug}]` citation tag referencing the source it was drawn from.

If a bullet or point cannot be grounded in any entry in `$FILTERED_SOURCES` — no source directly supports it — mark it with `⚠️ 需補充調查` immediately after the point text (before any citation tag). Do not silently include unsupported claims.

**Outline format**:

```
## {Section Title}

- {Point} [source: {slug}]
- {Point} [source: {slug}]
  - {Sub-point} [source: {slug}]
- {Unsupported claim} ⚠️ 需補充調查
```

### 2. Show the outline

Output the outline in 繁體中文 and go on to Stage 4 with it as it stands. Precede it with the notice:
「大綱如下，接著照它填寫；要改結構隨時說，會照新的重寫。」

Store the outline as `$OUTLINE` for use in Stage 4.

Entries marked `⚠️ 需補充調查` go on the gap list (Stage 4 §3), each with its section title.

Pass `$OUTLINE`, `$FILTERED_SOURCES`, and `$TOPIC` to Stage 4 — Fill In.

## Stage 4 — Fill In

Receives `$OUTLINE`, `$FILTERED_SOURCES`, and `$TOPIC` from Stage 3. Writes prose for each outline section, and checks for gap triggers after each section.

### 1. Write prose section by section

For each section in `$OUTLINE`, write a paragraph or set of paragraphs that expand the bullet points into coherent prose. Use only information grounded in `$FILTERED_SOURCES`. Claims marked `⚠️ 需補充調查` in the outline follow a binary rule: a claim with no supporting entry in `$FILTERED_SOURCES` at all is always excluded from the prose; a claim with partial support is kept, accompanied by a one-sentence note that it requires additional research.

The prose must retain source attribution at paragraph level minimum, carrying the outline's `[source: {slug}]` tags (or an equivalent inline tag the note defines once, near the top). Converting a tagged outline into untagged prose is a contract violation.

Track the number of times you revise any single section. This count is used by the gap trigger checks below.

### 2. Gap trigger checks (after each section)

After completing each section's prose, check all three gap triggers. If **any** trigger fires, handle the gap (§3 below) before writing the next section.

**Trigger 1 — Repeated edits**: the same section has been reworked ≥ 2 times (same content revised repeatedly without settling). Reset rule: after a gap-fill supplies new sources and the section is rewritten with them, reset that section's revision count to 0.

**Trigger 2 — Single-source dependency**: a critical claim in the section is supported by only one source (only one entry in `$FILTERED_SOURCES` backs it). Observable definition: any claim in the section that carries a `[source: {slug}]` citation tag in `$OUTLINE` is a critical claim — no further judgment call. Scoping rule: when `|$FILTERED_SOURCES| ≤ 2`, this trigger fires at most ONCE per run — one line on the gap list covering the whole digest, not one per section; the sections it would otherwise have flagged get a `⚠️ 單一來源` annotation instead.

**Trigger 3 — Core concept opacity**: the section's prose leans on a core term it cannot define from the sources. Observable definition: for each core term the section's prose carries over from an outline point tagged `[source: {slug}]`, attempt to write a one-sentence definition of that term using only `$FILTERED_SOURCES` content and place that sentence into the prose; if the sentence cannot be written and placed, the trigger fires; if it is written and placed, the trigger does not fire — your own assessment of how well you understand the concept is never the test, no further judgment call.

### 3. Gap handling

A gap does not hold the digest. Write the section from what the sources do support, keep `⚠️ 需補充調查` where they do not, put the gap on the list — the section, the trigger, and the kind of source that would close it — and go on. The list goes into the closing message, one line each:
「[第N節] 缺口：{觸發原因}；補上{哪一種來源}就能補齊。」

When the user comes back with sources for a section, URLs first pass through the Stage 1 §1 route (`$baransu:read --save` capture) to obtain their `material/{slug}/index.md` paths, and only then enter the scoped Stage 2 scoring; slug supplements resolve directly as Stage 1 §3 does. Run Stage 2 scoring on these new sources only, append them to `$FILTERED_SOURCES`, and rewrite that section.

### 4. Critical apparatus — 批判層 (mandatory)

After all sections have been written, the draft must end with a 批判層 block: four short sections, each grounded in analysis already performed in earlier stages (Stage 2 scoring, Stage 3 grounding, this stage's gap checks) — never fabricated here from scratch:

- 「## 來源矛盾點」 — every place the sources disagree, each with a one-line adjudication (which reading is better supported and why). If a genuine cross-check across `$FILTERED_SOURCES` found no contradictions, state 「已交叉比對，未發現矛盾」 affirmatively — silence is not allowed.
- 「## 缺少資訊與盲點」 — concrete missing angles the sources do not cover.
- 「## 各來源信度評分」 — persist the Stage 2 §2 scores as a table: `slug | 多情境適用性 | 預測力 | 通用性 | 依據` where 依據 is a one-line observable-signal justification per source. Bare numbers without justification are non-compliant.
- 「## 建議後續調查角度」 — prioritized next-step angles for further investigation.

### 5. Handoff to Stage 5

After the 批判層 block is appended, collect the full prose (all sections plus the 批判層 block) into `$DRAFT`. Pass `$DRAFT` and `$TOPIC` to Stage 5 — Refine.

## Stage 5 — Refine

Receives `$DRAFT` and `$TOPIC` from Stage 4. Polishes the draft via `$baransu:write`, extracts the refined output, and writes the final digest file.

### 1. Language detection

Inspect `$DRAFT` directly: if it contains ≥1 CJK character, set `$LANG=zh`; otherwise set `$LANG=en`. Do not shell out for this check.

The threshold is one character — a single CJK character is sufficient to trigger `$LANG=zh`.

### 2. Call $baransu:write in Refine mode

The Refine pass covers the prose sections only; the trailing 批判層 block (Stage 4 §4) must be carried through intact. Before calling `$baransu:write`, split `$DRAFT` at the 批判層 boundary (the 「## 來源矛盾點」 heading): only the prose portion is passed to `$baransu:write`; the 批判層 block is held back verbatim and re-appended in §3.

Call `$baransu:write {$LANG}` passing the prose portion of `$DRAFT` as the input, and ask it to apply every change point（「全部」）, so a draft long enough for its long-form path still comes back as full text. The explicit language prefix (`zh` or `en`) is always provided — do NOT omit the prefix or rely on `$baransu:write` auto-detection.

`$baransu:write` Refine must treat citation tags (`[source: {slug}]` or the note's declared equivalent) as content — never polish them away.

`$baransu:write` returns output in the Refine format:

```
**Before:**
[original text verbatim]

**After:**
[revised text]

**修正說明：**
- [rule tag]: [change description]
```

### 3. Extract the After segment

From `$baransu:write`'s output, extract only the content between `**After:**` and the next `**修正說明：**` heading. Discard the `**Before:**` section and the `**修正說明：**` section entirely. The extracted text is the refined prose; store it as `$REFINED_BODY`.

On its long-form path `$baransu:write` returns the `**After:**` block without a `**Before:**`; extract it the same way.

If `$baransu:write`'s output contains no `**After:**` marker (e.g. it classified the input as Generate/Proofread rather than Refine, or returned an unexpected shape): do NOT write an empty or truncated digest. Set `$REFINED_BODY = $DRAFT` (prose portion) verbatim and continue.

If the Refine pass produced no changes (After == Before): log 「Refine 無變更」 and proceed — that is a legal outcome, not a failure.

After extraction, verify citation retention: if the prose passed to `$baransu:write` contained citation tags but `$REFINED_BODY` now contains zero, the polish discarded content — restore `$REFINED_BODY = $DRAFT` (prose portion).

Finally, re-append the held-back 批判層 block verbatim to the end of `$REFINED_BODY`.

### 4. Derive digest slug

Derive `$DIGEST_SLUG` from `$TOPIC` by applying the `$BRIEF_SLUG` derivation in Stage 2 §4b exactly — same steps, including what it does when the result is empty. Identical topics must yield identical slugs on both paths.

### 5. Write digest file

The frontmatter block below is the authoritative YAML schema — do not deviate from it. `references/digest-frontmatter.md` carries per-field prose and a complete example; consult it only if a field's meaning is in doubt.

Write to `.codex/learn/digests/{$DIGEST_SLUG}.md`. If a file with the same slug already exists at the target path, first rename it to `{$DIGEST_SLUG}.{existing created_at ISO timestamp}.bak` in the same directory, then write the new file.

File structure:

```yaml
---
topic: "{$TOPIC}"
sources:
  - slug: "{slug}"
    url: "{原始 URL}"
created_at: "{ISO 8601 timestamp}"
language: "{$LANG}"
phases_completed:
  - collect
  - digest
  - outline
  - fill_in
  - refine
---
```

Followed by `$REFINED_BODY` as the Markdown body: the refined prose sections ending with the intact 批判層 block（來源矛盾點 / 缺少資訊與盲點 / 各來源信度評分 / 建議後續調查角度）.

The `sources` array must list every source in `$FILTERED_SOURCES` (the sources that survived Stage 2 scoring). For sources acquired from local files, the `url` value takes the form `local:{path}`. The `language` field must be exactly `"zh"` or `"en"` — the value of `$LANG`.

Never leave a draft duplicate beside the digest — cleanup is tracked, never judged after the fact: whenever Stage 4 or Stage 5 writes an intermediate draft file to disk, immediately record that file's absolute path in the named list `$TEMP_FILES` at the moment of writing. After the digest file is written, apply this explicit gate to cleanup: if a path is in `$TEMP_FILES` AND the path lies under `.codex/learn/`, then delete it; any path not in `$TEMP_FILES`, or located outside `.codex/learn/`, must never be deleted.

### 6. Completion notice

Output (繁中):
「digest 已儲存至 .codex/learn/digests/{$DIGEST_SLUG}.md」
「想讓我帶你讀懂這份筆記：$baransu:teach-me .codex/learn/digests/{$DIGEST_SLUG}.md」
Then each 「此處採預設」 of the run and each line of the gap list, one line each, with how to change it.
