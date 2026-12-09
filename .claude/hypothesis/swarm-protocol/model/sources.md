# 模型各部分的出處

| 模型檔 | 定義 | 出處 |
|---|---|---|
| `Swarm.tla` | `V` | user. Source: plugins/baransu/skills/swarm/SKILL.md (The board, The |
| `Swarm.tla` | `V` | the design decisions in ../README.md. |
| `Swarm.tla` | `Take`, `Report` (`partial`, the two kinds in `resumed`) | plugins/baransu/skills/_shared/scripts/nest/nest.mjs, the settling step of `run`: a bee that ended with no report is called back once per attempt (`recalled`), a second silence fails the attempt; a reviewer that judged at least one find and ended is carried on by another bee (`judged`), and one that judged none fails the attempt. plugins/baransu/skills/_shared/nest.md, the `run (settling)` row. |
