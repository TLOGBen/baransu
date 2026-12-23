# 模型各部分的出處

| 模型檔 | 定義 | 出處 |
|---|---|---|
| `Swarm.tla` | `V` | user. Source: plugins/baransu/skills/swarm/SKILL.md (The board, The |
| `Swarm.tla` | `V` | the design decisions in ../README.md. |
| `Swarm.tla` | `Take`, `Report` (`partial`, the two kinds in `resumed`) | plugins/baransu/skills/_shared/scripts/nest/nest.mjs, the settling step of `run`: a bee that ended with no report is called back once per attempt (`recalled`), a second silence fails the attempt; a reviewer that judged at least one find and ended is carried on by another bee (`judged`), and one that judged none fails the attempt. plugins/baransu/skills/_shared/nest.md, the `run (settling)` row. |
| `Swarm.tla` | `bees`, `Born`, `Gone`, `Leave`, `Lingers` | `alive` is the bee's process, `listed` what the nest believes: plugins/baransu/skills/_shared/scripts/nest/nest.mjs, `hold` and `keep` (the keeper starts the bee and holds `logs/<unit>.lock` until it has ended) and `lives` (the nest looks at that lock). A bee goes on for a moment after its `report`, which only writes the report; `Lingers` turns that moment on. |
| `Swarm.tla` | `NoneListed` (in `Start`, `ResumeWorker`, `ResumeOn`) | nest.mjs, `working`, asked by `startable`, by the respawning half of `fill` and by `dispatch`; nest.md, "No bee starts on a task or a path that another bee's process is still on". |
| `Swarm.tla` | `AcceptLeaving` | nest.mjs, the `accept` command, which takes an unread report whether or not its bee has ended. |
| `Swarm.tla` | `FailNow` | nest.mjs, the `fail` command: `stopAll`, then `end`, then `failAttempt`. |
| `Swarm.tla` | `Misjudge` (only with Variant `falseEnd`) | the fault up to 8.70.1: nest.mjs recorded the shell's process id, which Windows ends with node while the bee inside goes on. |
| `SwarmRules.tla` | `R13`, `NoneAlive`, `Touch` | plugins/baransu/skills/swarm/SKILL.md, "no two bees ever touch the same thing"; `NoneAlive` in `Startable` because a path a living bee is on is not free. |
