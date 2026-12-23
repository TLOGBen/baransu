## Contents

- Empty Keyword Fail-Fast
- Search Command
- Output Format
- Candidate Shape
- Which One Is Read
- No Results
- PDF URL Available Path
- DOI-Only Path
- Frontmatter

# Academic Paper Search Acquisition

## Empty Keyword Fail-Fast

If `/read --topic ""` (empty keyword): output 「請提供關鍵字」 and stop. Do not invoke `search-papers.py`.

This guard is shared with the other three search-type lanes (`--web` / `--gh` / `--x`) per `requirement.md` REQ-008 Scenario 3 (cross-cutting fail-fast).

---

## Search Command

```bash
python3 "$CLAUDE_SKILL_DIR/scripts/search-papers.py" "{keyword}" 2>/dev/null
```

Replace `{keyword}` with the user's search term (quote it to handle spaces).

---

## Output Format

The script outputs a JSON array. Each entry contains:

```json
{
  "title": "Paper Title",
  "authors": ["Author One", "Author Two"],
  "year": 2024,
  "abstract_preview": "First 2–3 sentences of the abstract...",
  "pdf_url": "https://example.com/paper.pdf",
  "doi": "10.1234/example",
  "source": "semantic_scholar"
}
```

Fields `pdf_url` and `doi` may be `null`.

---

## Candidate Shape

Normalize each paper entry to the shared candidate shape:

```json
{
  "url": "{pdf_url or https://doi.org/{doi}}",
  "title": "{title} ({year})",
  "description": "{authors[0]} et al. — {abstract_preview} — [PDF available] or [DOI only]",
  "meta": {
    "authors": "{authors}",
    "year": "{year}",
    "pdf_url": "{pdf_url}",
    "doi": "{doi}",
    "source": "{source}"
  }
}
```

---

## Which One Is Read

Per `references/acquisition/candidate-selection.md`: the first by `search-papers.py`'s own ranking; the rest are listed. The picked paper goes through the Acquire → Convert → Organize pipeline (Organize runs in save mode only; peek mode ends at Peek finish).

---

## No Results

If the script outputs an empty JSON array (`[]`):
- Report: "未找到相關論文，請嘗試調整關鍵字"
- Stop.

---

## PDF URL Available Path

When `pdf_url` is non-null:
- Use `pdf_url` as the target URL.
- Route to the web-static.md **PDF URL Routing** flow.
- Slug is derived from the paper title.

## DOI-Only Path

When `pdf_url` is null but `doi` is non-null:
- Construct the URL: `https://doi.org/{doi}`
- Route to the web-static.md **Local-First Fetch** flow (general HTML); whether the Proxy Cascade runs, and what is reported when it does not, follows that file's rule (this `doi.org` link was found by this run's own search). When no proxy runs and the fetch failed, no `material/` entry is created for this paper.
- On success, note in the `material/{slug}/index.md` frontmatter and in the user-facing report: "已抓取摘要頁面而非全文 PDF"

---

## Frontmatter

The resulting `material/{slug}/index.md` frontmatter must include:

```yaml
acquire_via: "topic"
```

(See `SKILL.md` Stage 3 §5 for the full schema.)
