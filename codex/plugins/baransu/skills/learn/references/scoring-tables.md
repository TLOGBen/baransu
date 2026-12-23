# scoring-tables.md — Stage 2 scoring-table output templates

This file holds the two verbatim output templates for SKILL.md Stage 2 §3
(Show the scoring table). The two forms are mutually
exclusive per run: use the **lane-grouped form** when §3.5 fan-out was
triggered, the **combined form** otherwise (the layout rule in SKILL.md
Stage 2 §3 decides which). Render the chosen template exactly as written —
do not restructure the headings or table columns. The `url` column carries
each source's `source_url` so near-duplicate URLs (trailing slash / query
string variants) are visible to the user, who may drop some.

## Lane-grouped form (when fan-out was triggered)

```
## 消化評分結果

以下來源全部保留，接著往下做；要拿掉哪些，回覆 slug 就好。

## academic
| 來源 slug | url | 多情境適用性 | 預測力 | 通用性 |
|-----------|-----|-------------|--------|--------|
| {slug-a1} | {source_url} | {1-5}       | {1-5}  | {1-5}  |

## web
| 來源 slug | url | 多情境適用性 | 預測力 | 通用性 |
|-----------|-----|-------------|--------|--------|
| {slug-w1} | {source_url} | {1-5}       | {1-5}  | {1-5}  |

## gh
| 來源 slug | url | 多情境適用性 | 預測力 | 通用性 |
|-----------|-----|-------------|--------|--------|
| {slug-g1} | {source_url} | {1-5}       | {1-5}  | {1-5}  |

## x
| 來源 slug | url | 多情境適用性 | 預測力 | 通用性 |
|-----------|-----|-------------|--------|--------|
| {slug-x1} | {source_url} | {1-5}       | {1-5}  | {1-5}  |
```

Sources with `lane=null` group under a `## direct` heading with the same
column structure.

## Combined form (non-fan-out inputs — all sources `lane=null`)

```
## 消化評分結果

以下來源全部保留，接著往下做；要拿掉哪些，回覆 slug 就好。

| 來源 slug | url | 多情境適用性 | 預測力 | 通用性 |
|-----------|-----|-------------|--------|--------|
| {slug-1}  | {source_url} | {1-5}       | {1-5}  | {1-5}  |
| {slug-2}  | {source_url} | {1-5}       | {1-5}  | {1-5}  |
```
