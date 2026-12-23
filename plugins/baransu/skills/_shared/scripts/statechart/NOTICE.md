# Third-party notice — statechart

The TypeScript program in this folder is the `statechart` skill's scripts from Cursor's pstack plugin ([cursor/plugins](https://github.com/cursor/plugins), `pstack/skills/statechart/scripts/`, as of commit `dc596cc`, 2026-12-07; its Lean 4 mode arrived upstream in `4d5593e`), by Lauren Tan, under the MIT License in `LICENSE`. `../../statechart.md` restates the upstream `SKILL.md` in this repo's words; no upstream text is copied there.

Modifications, each named by file and symbol so the next upstream sync can find it:

- Omitted: `test/`, `tsconfig.json`, the upstream `SKILL.md` and `references/render.md` (Pele rendering lives in `../statechart-tools/render.mjs`).
- Every comment is removed, in every file, `lean/Extract.lean` included. This repo's code carries no comments.
- `package.json` keeps only `name`, `private` and `type`; the test script and `fast-check`, which only the tests used, went with `test/`.
- `statechart.ts` `codeOf`: the detached worker and janitor are spawned with `windowsHide: true`, so neither opens a console window on Windows.
- `statechart.ts` `USAGE`: the `--view` help names the `rules` export.
- `frontends/spec.ts` `parseXml`: the tokenizer's pattern has a `<![CDATA[ ... ]]>` alternative, read as text. Newer SANY releases wrap module comments in CDATA, and the upstream parser, written against TLC 1.7.4, misread any spec that extends `Sequences`.
- `frontends/dot.ts` `parseDot` and `frontends/messages.ts` `actionOf`: an action's name ends at `(`. Newer TLC releases print a parameterized action with its arguments (`Send(1,"a b")`), and the upstream patterns, written against TLC 1.7.4, cut the name in the middle of a string argument. The same change is proposed upstream in cursor/plugins#1288, not merged as of 2026-12-23.
- Reader-facing chart: the view may export `rules`, each rule's name mapped to the reader's words. `frontends/view.ts` `VIEW_EXPORTS` lists it and `checkView` checks it (a plain object of strings) and returns it; `ir.ts` types `View` and `Chart` carry it; `passes/regions.ts` `drawRegions` passes it on. `backends/mermaid.ts` `mermaidLines` writes the legend (「圖例」) and the regions group (「同時」) in Chinese with those words, joins rule names the Chinese way, and adds under each marked state a line naming the rules it breaks (「打破 …」, or 「可能打破 …」 when only some model states behind it break the rule). The report keeps upstream's English and rule names.
- Lean 4 mode, pinned to Lean `v4.35.0` instead of upstream's `v4.34.1`, the toolchain the local Mathlib project uses: `lean/ir.ts` `SUPPORTED_LEAN`; `lean/toolchain.ts` `SUPPORTED_RELEASES` holds the `v4.35.0` release assets with the sha256 digests the release publishes, and `PlatformKey` and `platformKeyOf` add `windows_x86_64`. Upstream's corpus, rerun on `v4.35.0` with the version string changed, gives the same reports and charts.

No other upstream line is changed.
