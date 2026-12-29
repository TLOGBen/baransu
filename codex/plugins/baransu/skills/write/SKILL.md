---
name: write
description: "When something has to be written or said to people, someone has a head full of thoughts and can't get to the point, or a text is clumsy, has typos or sounds like AI, open this before you touch it, and get it right."
compatibility: Designed for Claude Code; ported to Codex.
metadata:
  version: 0.1.0-codex
---

# write — bilingual copywriting assistant

A good piece is useful to a particular reader, clear on one pass, and could only have come from this author. The rule sets below take care of the second. The first and third come from the material, so `$baransu:write` looks for the point and for what only the author knows, and says what is missing instead of filling the gap.

Four modes, chosen in Stage 1: Shape turns a heap of thoughts into a piece, Refine works on a finished text, Generate writes from a request, Proofread reports errors.

---

## Outcome Contract

- **Outcome**: Per the language prefix (zh/en) or auto-detection, complete one shaping (Shape), rule-driven refine (Refine), generation (Generate), or document proofread (Proofread). The author can see what was done to their words: what was cut (Shape), which rule changed what (Refine), or each finding (Proofread).
- **Done when**: Shape output opens with the point in one sentence, every fact in the piece comes from the material, and what was cut and what is missing are listed; or Refine output contains Before/After plus per-rule 修正說明, or for a long text the applied fragments with their rules and the numbered rest (or Generate output carries a format/tone note), and no floor-rule violations remain (zh 5/7/8 禁對仗句/禁排比/禁名詞化; en 5/7 plus the en 8 em-dash ban); or Proofread has written `錯字修改.html` containing the six-column findings table and reported the file path plus a finding count.
- **Evidence**: The structure of the output body — Shape's 重點 / 拿掉的 / 還缺 lines around the piece; Refine's Before / After / 修正說明 three sections with rule tags (or the format/tone note attached to the Generate piece), each item cross-checkable against the embedded rule sets; for Proofread, every table row's 錯誤類型 maps to one of the three fixed labels (錯別字／用語不妥／語句不通順) and carries a 建議修正 plus 修改原因.
- **Output**: The shaped, revised or generated piece output in the conversation, or — for Proofread — a self-contained `錯字修改.html` file carrying its own inline styling (it reads no design-system file from the project); operational notifications are Traditional Chinese, content language follows the prefix or detection result.
- **Automation**: ultracode=neutral, loop=drivable（whoever is there: pick what you would recommend, say so, and go on. Which steps wait for the user is in `../_shared/loop-contract.md` §2: read it before the first step that changes anything beyond this skill's own files, and before stopping for the user; §3 too, when /loop, cron or a Workflow drives the run）

## User-facing language

**Exception to baransu default**: this skill does not output everything in Traditional Chinese.

- **Operational notifications** (mode detected, fallback used, error messages, rule application summary labels): Traditional Chinese (繁體中文).
- **Content output** (the piece in Shape and Generate modes; the revised text in Refine mode): follows the language prefix (`zh` → Chinese, `en` → English) or auto-detection result.

This exception is intentional. The skill's purpose is language-targeted copywriting; forcing all output to Traditional Chinese would defeat its own goal.

## Constraints

- Single-pass only. No iterative refinement loop inside the skill. If the user wants a different result, they re-invoke. (Applying more of a long-form Refine's listed change points when the user names them is part of the same pass, not a refinement loop.)
- Content output language follows the prefix (or auto-detection); in Refine and Proofread a text already in the other language keeps its own (Prefix–content mismatch, below). Operational notifications are always Traditional Chinese.
- Generate mode vague-topic fallback is always short prose. Do not ask the user to clarify before outputting — produce something and let the user re-invoke with a more specific prompt if needed.
- Proofread mode reports, never rewrites: it emits the findings table, not a corrected document. It never fabricates a page number — unknown page → 「—」. It never routes through $baransu:draw (a findings table is analysis output, not a visual); it renders the HTML directly with its own self-contained styling and reads no design-system file from the project. Precision over recall: an empty table is correct when the document is clean.

---

## Direct language and response shape

Say what the thing does, not how it feels: name the mechanism, the number, or the instruction (「`.toSQL()` 回傳實際送進資料庫的那串 SQL」, not 「看得懂的 SQL」). Test each sentence twice: can it be restated as a concrete fact, instruction, or number, and would it read unchanged in another project's text? A sentence that fails the first test or passes the second says nothing about this subject; rewrite it or cut it. The concrete detail must come from the source text or the user. When neither has it, never invent one: in Refine, name the missing detail in 修正說明 so the user can re-invoke with it, or cut the sentence; in Generate, write shorter. A fabricated specific is worse than the vague original. Literal wording follows from the same rule: metaphor, flourish, personified code, and mannered phrasing add connotations nobody chose. Keep a figurative phrase only when the user asks for it or the source text's meaning depends on it. This applies to technical prose and ordinary copy, in both languages.

Use lists only when the user asks for them or when the content has enough distinct parts that a list makes it clearer. When the user requests minimal formatting, use plain paragraphs without headings, bullets, lists, or bold emphasis. In conversational, personal, or emotional writing, use plain prose.

When the user is clarifying intent or asking a clarification question rather than asking for a piece of writing, briefly state the understanding and stop. Do not resume a prior writing task or turn the clarification into a test unless the user explicitly asks.

---

## Embedded rule sets

### zh rules (sparanoid compact)

**Application method**: format rules are applied mechanically; style rules are applied by semantic judgment.

#### 格式規則

1. **Spacing**: Add one half-width space between a Chinese character and adjacent half-width ASCII (letters, digits, symbols such as `+`, `%`, `$`). No space before or after full-width punctuation.
2. **Punctuation**: Use full-width punctuation （，。！？；：「」） inside Chinese sentences. Use half-width punctuation in English-only phrases embedded within Chinese text.
3. **Numbers**: Use half-width Arabic numerals (123, not 一二三) for data: measurements, dates, percentages, counts the reader may compare. Everyday counts stay in characters, as people say them (兩個人看、一個畫面、九成).
4. **Proper nouns**: Preserve original capitalization for brand names, product names, and technical terms (iPhone, GitHub, macOS, Claude Code).

**Standard terms** (not a numbered rule): use the Taiwan government-standard form where models habitually write a variant that reads fine but is non-standard — 介接 (system integration / interfacing), never 界接. Proofread flags the variant as 用語不妥.

#### 文體規則 — 反 AI 腔

5. **禁用二元對仗句（翻案腔全類）**：禁的是修辭動作，不是字面——先立一個讀者並沒有的誤解，再推翻它替下文抬價。「不是X，而是Y」是最常見外衣；換一套字繼續做同一個動作仍然命中：「並非…而是…」「不在於…而在於…」「與其說…不如說…」「表面…實際…」「看似…實則…」「你以為…其實…」「回頭才發現」「說到底」「A不重要，重要的是B」，以及省字（「不是A，是B」）與跨句（「不是A。而是B。」）變形。清單是舉例不是邊界。改法：判斷從正面下——先給判斷，再把依據放在旁邊（例：「她哀悼的不是過去，而是童年」→「她哀悼那個還相信故事有結局的童年」）。只有文章真的用材料走過從誤解到修正的過程，自我修正才可保留，且不得套用上述任何句式。「不只…還…」是正常中文遞進可用；出現在翻案位置替下文抬價時，按本條處理。
6. **避免無感官錨點的抽象金句**：「成長是孤獨的旅程」「內在的真實」這類缺乏感官細節的金句。改法：加入具體可視覺化的細節，細節只能來自原文或使用者提供的材料（同 rule 9 的假細節禁令）。檢驗：這段文字能拍成電影嗎？不能 → 缺少感官錨點。
7. **避免純裝飾性的三段排比**：「不是A，不是B，而是C」「願妳X，願妳Y，願妳Z」這類以節奏感為目的的排比。若排比各項有實質內容差異則可保留；純裝飾性的節奏堆疊須打散改寫。
8. **禁用概念名詞化**：「○○感」「○○性」「○○化」的組合（自我的探索、認同感的建構、孤獨的覺察）。改法：改用動詞或具體短語（「找自己」「知道自己是誰」「發現自己很寂寞」）。
9. **禁用飄浮敘事錨點——但不得以假細節替換**：「某個午後」「在這個忙碌的城市裡」「我認識一個朋友她」「曾經有個人告訴我」。改法：換成具體時間、地點、人名——**且具體內容只能來自原文或使用者提供的材料**。模型自行編出的精確細節（凌晨三點、第三根菸、桌上的冷咖啡、窗外的雨）是假細節；假細節越具體，AI 味越重，比飄浮錨點更糟。Refine 時原文沒有真實細節可換 → 在修正說明標記該錨點並請使用者補真實細節（或建議直接刪掉錨點），不得代編；Generate 時只使用 prompt 裡給出的具體資訊，沒給就不寫錨點。
10. **「——」軟規則（voice-overridable）**：避免以破折號「——」充當邏輯連接詞（佔據「因為」「所以」「也就是」的位置）。改法：改用明確連接詞，或拆成兩句。此為軟規則，屬 voice cue 段定義的 voice-overridable 類別：voice preset 來源文體正當使用「——」（如節奏停頓、聲音延宕）時，依 preset 保留，不視為違規。

### en rules (compact English copywriting)

1. **Oxford comma**: Include a serial comma before "and" or "or" in lists of three or more items (a, b, and c).
2. **Active voice**: Prefer "We updated X" over "X was updated." Passive is acceptable when the agent is unknown or irrelevant to the meaning.
3. **Sentence length**: Aim for ≤ 25 words per sentence. Split longer sentences at natural conjunctions (and, but, because, which, where).
4. **Parallel structure**: Align grammatical form across list items and paired phrases (all verbs, all nouns, or all adjectives; never mixed).

#### Anti-AI voice

5. **No binary opposition**: Avoid standalone "It's not X, it's Y" sentence constructions that exist purely as rhetorical contrast. The ban targets the gesture, not the wording: any construction that first plants a misunderstanding the reader never had, then overturns it to inflate the next claim, counts as a hit — "The real question isn't X", "You'd think X, but", "It's less about X than Y", "X matters less than Y" included. State the judgment directly and put the evidence beside it: "She wasn't mourning the past. She was grieving a childhood where stories still had endings."
6. **Anchor claims**: Replace vague time/place/person references ("a friend once told me", "one afternoon", "in this busy city") with specifics — a name, a date, a location — taken only from the source text or the user. Vague anchors signal fabricated experience, and an invented specific is worse; without real material, flag the anchor in 修正說明 or cut it.
7. **No nominalization chains**: Prefer verbs and concrete phrases over noun-phrase stacks. "The exploration of one's identity" → "figuring out who you are". "The cultivation of resilience" → "learning to keep going".
8. **Em-dash tiering**: the em-dash U+2014 (—) is hard-banned in en output, with no exceptions. The en-dash U+2013 (–) is banned except inside numeric ranges (pages 3–5, 2010–2020). When a dash would join two clauses, use a period, a colon, or a comma, or restructure into two sentences. (The dash characters in this rule are mentions of the banned glyphs, not uses.)

---

## Stage 0 — Language detection

**Prefix parsing**: the user may prefix the invocation with `zh` or `en`:
- `$baransu:write zh [input]` → zh mode (zh rules + Chinese output)
- `$baransu:write en [input]` → en mode (en rules + English output)
- `$baransu:write [input]` (no prefix) → auto-detect

**Auto-detection rule**: if the input contains any Chinese character (any Unicode CJK block character) → zh. Otherwise → en. The threshold is one character — a single Chinese character is sufficient to trigger zh.

The prefix simultaneously determines the **rule set** and the **output language**. These cannot be set independently via this skill.

**Voice cue (optional, Refine mode)**: alongside the prefix, the user may pass an optional `voice="..."` cue:

- preset name (e.g. `voice="yu-guang-zhong"`) → if `references/{name}-voice.md` exists, read it as a stylistic reference; if it does not exist, do not abort and do not silently drop the voice — fall through to the descriptor rule immediately below, using the preset string itself as the stylistic descriptor, and emit the operational notification 「找不到 voice preset {name}，改以字面風格描述套用」. Never substitute a different preset and never ask the user to pick one; the fallback target is fixed. A voice applied via this fallback is bound by exactly the same two semantic classes stated below — the must-not-override floor still applies at every match, and the voice-overridable class remains zh rule 10 only.
- named author or descriptor (e.g. `voice="和菜頭"` or `voice="像和菜頭那種口語部落格"`) → use the string directly as a stylistic reference

When provided, Refine adjusts wording toward the voice while still applying the rule set. Voice cue is **optional**; when omitted, Refine behaves as before. In the other modes, voice cue is silently ignored; Shape keeps the author's own voice.

Rules interact with voice in two semantic classes:

- **Must-not-override floor**: the anti-AI 味 floor, qualified per language — zh rules 5, 7, 8 (禁對仗句 / 禁排比 / 禁名詞化); en rules 5 and 7 (No binary opposition / No nominalization chains), plus en rule 8's em-dash ban, which is unconditional by its own text (en has no parallelism rule). Voice cue never overrides these — they continue to apply at every match regardless of voice.
- **Voice-overridable rules**: rules explicitly marked as soft. Currently only zh rule 10 (the 「——」 soft rule) belongs to this class. When the active voice preset's source style legitimately uses the flagged construction (e.g., a preset whose author employs 「——」 as a rhythmic pause), the preset overrides the soft rule for those instances; without such a preset, the soft rule applies normally. A rule joins this class only by being explicitly labeled voice-overridable in its own text — unlabeled rules are never overridable.

**Prefix–content mismatch (Refine and Proofread modes)**: when the prefix names one language and the text is in the other (e.g., `en` with a Chinese body), the text decides: its own language's rule set and scan lens apply, the result stays in that language, and the first line says so:

> 「前綴寫的是 en，內容是中文，照中文的規則處理；要的是翻成英文，說一聲。」

Generate mode is **not** affected by mismatch — the prefix determines the language of the generated piece, not the language of the request prompt itself.

---

## Stage 1 — Mode classification

Before classifying a writing operation, check whether the input is only a clarification of intent or a clarification question. If it is, follow the Direct language and response shape rule: hand back the understanding briefly, then wait. Do not classify it as Generate.

Classify the input as **Shape**, **Refine**, **Generate**, or **Proofread**.

**Shape** when the input is the user's own raw material and what they want is the piece it could become:
- A voice transcript, scattered notes, or a rambling explanation, with a request such as 整理成一篇、理一下、講重點、我想說的是…, "help me say this", "turn this into".
- A request for something to be said aloud (講稿、簡報、開場、pitch, talk) that comes with material. The transcript or notes may be a file.

Other people's articles to be digested into notes belong to `$baransu:learn`.

**Refine** when:
- The input is an existing text body (declarative prose, an email draft, a paragraph, a product description).
- The input contains an explicit refine keyword (潤色、潤稿、改寫、修改、revise、edit、improve、polish) **paired with** an attached text body.

**Generate** when:
- The input is a request prompt with no attached text body ("幫我寫一封…", "write a…", "draft a…", "compose a…").
- The input is imperative/request in tone and contains no existing text to work on.

**Proofread** when:
- The input contains an explicit proofread keyword (校對、校稿、找錯字、抓錯字、挑錯、錯別字、proofread) **paired with** a document or text body to scan.
- The input is a document file path or inline body whose stated intent is to find errors and produce an error report (not to rewrite the text). The defining signal is **report, don't rewrite**: the user wants a list of what's wrong, where, and why — not a corrected version of the prose.

**Conflict resolution** (highest priority wins): **Proofread > Refine > Shape > Generate**. An explicit refine keyword keeps the author's order: the text stays Refine even when it rambles, and 修正說明 may say that Shape is available.
- A proofread keyword paired with a document → **Proofread**, even if a refine keyword is also present (proofreading "report the errors" is a stronger intent signal than "polish this"). Example: 「幫我校對這份文件，找出錯字」→ Proofread.
- Request-tone phrasing AND a refine keyword paired with an existing text body → **Refine wins** over Generate. The presence of a refine keyword plus existing content signals user intent more reliably than surface grammatical tone. Example: 「幫我潤色這段：[paragraph]」→ Refine.

When genuinely uncertain (no explicit keyword, no clear existing body) → default to **Generate**. Exception: if the sole input is a document file path with no accompanying keyword → **Proofread** (matching the argument-hint `file/path=校對`), never Generate — a file handed to `$baransu:write` is a document to check, not a prompt to generate from. The cost of generating something new is lower than silently discarding user content.

Report classification to the user in one line before proceeding:
- 「偵測到成形模式（zh／en）」
- 「偵測到潤色模式（zh／en）」
- 「偵測到生成模式（zh／en）」
- 「偵測到校對模式（zh／en）」

---

## Stage 2 — Execute: Refine path

Apply the rule set for the detected language (zh rules or en rules from the embedded sets above).

Also read `references/writing-principles.md` — the shared section plus the detected language's section — and, for each principle listed there, apply it if and only if the input contains at least one matching instance; when a principle matches, it must emit a style tag to the 修正說明 (e.g., `動詞直用`、`具象優先`、`Cut filler`、`Short words`) — a principle that matched but produced no tag is a missed application. One change carries one tag: when several principles motivate the same edit, use the most specific, and a sentence cut whole carries the tag that cut it.

When the text is technical — a README, doc page, RFC, technical article, PR description or commit message — also read `references/technical-writing.md` and apply it the same way, tagging each change with the rule it applied (e.g., `一句一事`、`條件在前`、`真名`、`Pick the mode`).

Additionally, read context cues (salutation style, register of existing vocabulary, audience implied by content) to derive tone, then apply that tone by substituting **register-bearing tokens only** — salutations, closings, and modal/politeness words (e.g. 您好／嗨、敬上／掰、請／麻煩；Dear/Hi, Regards/Cheers, kindly/please). Do NOT alter content nouns or verbs (the words that carry the message's subject matter and actions) for tone reasons — those change only when a mechanical rule dictates it. This bounds tone adjustment to a determinate edit set: the Formal/Conversational Signal→Tone mapping rewrites only the register-bearing slots, never the substance. Derive tone by applying the **same Signal→Tone mapping as Stage 3's Tone-detection table** (no separate criterion): a 正式／商務／business signal → Formal; a 朋友／輕鬆／casual／口語 signal → Conversational; no signal → leave word choice unchanged and apply the mechanical rules only. Tone adjustment is supplementary — it does not override mechanical rule application.

**Long input handling**: when the input has ≥ 5 paragraphs OR ≥ 800 characters (zh) / ≥ 500 words (en), apply rule changes only to the most-impacted instance per rule, not to every match. Example: if the writing-principles entry 「的」克制 finds three sentences each with ≥ 3 「的」, change only the densest sentence and leave the other two alone. This preserves long-form rhythm and prevents the over-trim ("省詞略字") symptom from rule cascades.

The floor rules (zh 5/7/8 禁對仗句/禁排比/禁名詞化; en 5/7 plus the en 8 em-dash ban) are exempt from suppression and apply to every match regardless of input length.

**Long-form output: apply the floor, list the rest**: when the Refine output would be roughly 300 lines or longer, do not emit the whole-block Before/After rewrite. A whole rewrite at that size cannot be reviewed as a diff, and re-emitting the full text silently overwrites hand-tuned wording the rules never touched. Instead, apply the change points whose 理由 cites a floor rule, each fragment under its 位置 header so it can be spliced in, and list the others by number for the user to ask for:

```
**已套用：**

位置：[第 N 段／約第 X–Y 行]
[修改後的段落]
理由：[規則標記＋一句說明]

**其他變更點（未套用）：**

1. 位置：[第 N 段／約第 X–Y 行]
   原文：[原句逐字引用]
   建議：[修改後的句子]
   理由：[規則標記＋一句說明]

2. …

此處採預設：套用建議子集（floor 規則相關變更點）。要再套用其他項，回覆編號（例：「1 3」）或「全部」。
```

Untouched text is not re-emitted. Numbers the user sends later are applied the same way, ignoring any that are not on the list. When the request already says 「全部」 — `$baransu:learn` asks this way — or the user replies with it, emit the full revised text as a `**After:**` block followed by `**修正說明：**` (the standard Refine output shape, minus `**Before:**`, which is what $baransu:learn Stage 5 extracts from).

**Boundary between the two long-form mechanisms**: the input thresholds above (≥ 5 paragraphs OR ≥ 800 characters zh / ≥ 500 words en) govern **per-rule suppression** — how many instances each rule may touch. The ~300-line threshold governs **output form** — whole-block Before/After versus applied fragments and a numbered list, measured on the would-be output. They are independent and can co-occur: a 6-paragraph, 80-line text gets per-rule suppression with the inline Before/After format; a 350-line text gets per-rule suppression and the long-form format.

**Output format** (outputs below the ~300-line threshold; longer outputs use the long form above):

```
**Before:**
[original text verbatim]

**After:**
[revised text]

**修正說明：**
- [規則標記]：[具體改動說明]
- [規則標記]：[具體改動說明]
```

Rule tag examples for zh: `空格規則`、`標點規則`、`數字規則`、`專有名詞`、`語氣調整`、`動詞直用`、`「的」克制`、`具象優先`、`空洞形容詞`、`密度克制`、`禁對仗句`、`感官錨點`、`禁排比`、`禁名詞化`、`敘事錨點`、`假細節`、`破折號軟規則`、`段末總結`、`升華句`、`套話連接`、`節奏指紋`、`連接詞過密`、`同義迴避`、`動作留白`、`抒情包裝`、`黑話禁詞`、`客服腔`、`模糊出處`、`避險堆疊`、`格式痕跡`、`過度壓縮`、`講機制`、`主張`、`句間關係`、`結構提醒`、`voice 套用`.
Rule tag examples for en: `Oxford comma`、`Active voice`、`Sentence length`、`Parallel structure`、`Tone`、`No stale metaphors`、`Cut filler`、`Short words`、`One idea`、`No binary opposition`、`Anchor claims`、`No nominalization chains`、`Em-dash`、`Repeat the word`、`Rhythm variance`、`AI lexicon`、`Hollow tails`、`Rule of three`、`Format tells`、`Chatbot framing`、`Vague attribution`、`Hedge stacking`、`Over-compression`、`Say the mechanism`、`Claim`、`Sentence relation`、`Structure note`、`Voice applied`.

If no rules were triggered and no tone adjustment is needed, output:
> 「文字已符合規則，無需修改。」

---

## Stage 3 — Execute: Generate path

Before generating, read `references/writing-principles.md` — the shared section plus the detected language's section — and, when the piece is technical (a README, doc page, RFC, technical article, PR description or commit message), `references/technical-writing.md`, picking its mode before the first sentence. Apply those principles while composing — do not generate first and revise after.

**Format detection** from topic keywords in the request:

| Signal keywords | Format |
|---|---|
| email, 信, 郵件, 電子郵件, letter | Email (subject line + body) |
| 簡訊, 短訊, SMS, text, message | Short message (≤ 3 sentences) |
| 貼文, post, caption, 社群 | Social post (concise, platform-neutral) |
| 講稿, 簡報, 開場, 致詞, pitch, talk, speech | Spoken (read `references/shape.md` § When it will be spoken) |
| All other topics | Short prose (3–5 sentences) |

**Tone detection** from context:

| Signal | Tone |
|---|---|
| 正式, 商務, business, report, proposal, 報告 | Formal |
| 朋友, friend, 輕鬆, casual, chat, 口語 | Conversational |
| No signal | Neutral / professional |

**Vague topic fallback**: if the topic is too vague to determine what to write about (the request gives no subject matter, e.g., "write something" with no further context), generate a short prose piece (3–5 sentences) and append:
> 「主題未明，以短文嘗試呈現。如需調整，請補充主題再重新呼叫。」

When format is not identifiable but the topic is clear, silently default to Short prose (the table row "All other topics" already covers this — no notification needed).

**Output format**:

```
[generated piece]

---
格式：[Email／短訊／短文／文章／社群貼文／講稿] ｜ 語氣：[正式／輕鬆／中性]
```

When generating, also apply the embedded rule set for the detected language while composing — both format rules and anti-AI-voice rules (zh: 對仗句／翻案腔、純裝飾性排比、概念名詞化、飄浮錨點; en: including rule 8's em-dash hard ban) — in addition to the writing principles.

**Material-bound composition**: every sentence must add something new — a fact, an action, a consequence, a condition. Restating the previous sentence in different words is padding, not progression. When the prompt's material is thin, write shorter rather than inflate: length is a target, the material boundary is the floor. Never fabricate precise details (times, places, names, quotes) absent from the prompt — a fabricated specific reads more AI than a plain sentence without one.

**What only the author has**: when the piece is meant to persuade, teach or tell (a post, an article, a talk) and the prompt gives nothing personal to build on, the result will read like anyone's. Deliver it, then add up to three questions under the format line, headed 「補上這些，才會是你的文章」: what happened to them, what they measured, what they would defend. Ask only what would change the piece, each answerable in a sentence. A notice, an email or a message needs none.

---

## Stage 4 — Execute: Shape path

Read `references/shape.md`, then `references/writing-principles.md` (the shared section and the detected language's section), and `references/technical-writing.md` when the piece is technical. Compose with the embedded rule set as in Generate, taking the format label and the tone from its two tables; without a tone signal, keep the register the author speaks in. The floor rules hold here too, and so does the ban on invented details.

```
**重點：** [one sentence]

[the piece]

---
格式：[…] ｜ 語氣：[…]（講稿加：約 N 秒）
拿掉的：[what was left out, briefly enough to ask for it back]
還缺：[up to three questions only the author can answer, and any second point set aside, facts that do not line up; omit the line when nothing is missing]
```

---

## Stage 5 — Execute: Proofread path

Proofread does not rewrite the document — it **reports** errors as a reviewable table and renders that table to a self-contained HTML file. The primary target is Traditional Chinese (Taiwan) text; en input is supported for the typo / word-choice subset.

- Every finding carries exactly one of the three fixed 錯誤類型 labels: 錯別字 ／ 用語不妥 ／ 語句不通順.
- Report, don't rewrite: emit the findings table, never a corrected document.
- Never invent a page number — when a finding's page cannot be determined with confidence, write 「—」.
- Write target: `.codex/write/錯字修改.html` (create `.codex/write/` if absent); if `.codex/write/錯字修改.html` already exists, write to `錯字修改-<YYYYMMDD-HHMMSS>.html` in the same directory instead, and report the actual path written in the completion notification.

**When Proofread mode is detected, read `references/proofread.md` before executing Stage 5.** It holds the full procedure: source acquisition with page tracking, the error taxonomy with Taiwan-usage anchors, the six-field record spec, the HTML render spec, and the completion-report templates.
