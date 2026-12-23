# Web — Keyword Search Acquisition (`--web`)

## Search Command

Use the **WebSearch** built-in tool (not a shell command). Pass the user-provided keyword verbatim:

```
WebSearch(query: "{keyword}")
```

The tool returns a list of search result entries; treat the order as authoritative ranking.

---

## Output Schema

Normalize each WebSearch entry to the shared candidate shape:

```json
{
  "url": "{result URL}",
  "title": "{20-char truncated label}",
  "description": "{1-2 line snippet}",
  "meta": {
    "source_domain": "{hostname extracted from URL}",
    "snippet": "{full snippet text from WebSearch}"
  }
}
```

The candidate list is held in-memory only; not persisted.

---

## Which One Is Read

Per `references/acquisition/candidate-selection.md`: the first by WebSearch's own order; the rest are listed.

---

## Failure Modes

| Condition | Behaviour |
|-----------|-----------|
| Empty keyword (`$baransu:read --web ""`) | Output 「請提供關鍵字」 and stop. Do not invoke WebSearch. |
| WebSearch returns 0 results | Output 「web 搜尋無結果，建議改關鍵字」 and stop. Fetch nothing. Do not write `raw/` or `material/`. |
| WebSearch throws (API error / rate limit / geo-restriction / key missing) | Output 「web 搜尋呼叫失敗：{原因}」 and stop. Wording must be distinguishable from the 0-results message above. |

Do not fall back to other lanes. Do not silent-retry.

---

## Handoff

Hand the picked URL to `$baransu:read`'s existing URL routing in `SKILL.md` Stage 1 §9:
- `github.com` / `raw.githubusercontent.com` host → web-static.md GitHub section
- `.pdf` URL, or the local-first GET's Content-Type reports `application/pdf` → web-static.md PDF URL section
- Quality checks fail AND SPA signals match (response < 500 bytes or feature strings) → web-dynamic.md
- Otherwise → web-static.md Local-First Fetch flow（何時走代理照 web-static.md 的規則）

The existing `raw/{slug}/index.{ext}` → markitdown → `material/{slug}/index.md` chain is unchanged.

The `material/{slug}/index.md` frontmatter must include:

```yaml
acquire_via: "search:web"
```

(See SKILL.md Stage 3 §5 for the full frontmatter schema; this lane only adds the `acquire_via` value.)
