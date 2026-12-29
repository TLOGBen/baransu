import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const adapter = fileURLToPath(new URL("./lint-manual.mjs", import.meta.url));
const root = mkdtempSync(join(tmpdir(), "baransu-bot-test-"));
function run(cwd, status) {
  const p = spawnSync(process.execPath, [adapter, "--cwd", cwd], { encoding: "utf8", timeout: 20000 });
  assert.equal(p.status, status, p.error?.message || p.stderr || p.stdout);
  return JSON.parse(p.stdout);
}
try {
  const conf = join(root, ".claude", "lint");
  const src = join(root, "src");
  const missing = join(root, "no-config");
  mkdirSync(missing);
  assert.equal(run(missing, 2).status, "not-run");
  mkdirSync(conf, { recursive: true });
  mkdirSync(src);
  writeFileSync(join(conf, "config.toml"), `
[check.bot-fixture]
on = ["manual"]
file = "src/example.txt"
forbid = 'BOT_REJECT_ME'
severity = "error"
message = "BOT_FIXTURE_MATCH"

[check.bot-run-fixture]
on = ["manual"]
run = ["node", "-e", "process.exit(9)"]
severity = "error"
message = "BOT_EXEC_SHOULD_NOT_RUN"
`);
  const fixture = join(src, "example.txt");
  writeFileSync(fixture, "BOT_REJECT_ME\n");
  const bad = run(root, 0);
  assert.match(bad.report, /src\/example.txt:1 BOT_FIXTURE_MATCH/);
  assert.doesNotMatch(bad.report, /BOT_EXEC_SHOULD_NOT_RUN/);
  assert.match(JSON.stringify(bad.configurationDiagnostics), /bot-run-fixture/);
  writeFileSync(fixture, "okay\n");
  const good = run(root, 0);
  assert.doesNotMatch(good.report, /BOT_FIXTURE_MATCH/);
  console.log(JSON.stringify({
    status: "pass", engine: bad.engine, engineSourceHash: bad.engineSourceHash,
    checks: ["forbidden token detected at src/example.txt:1", "clean fixture did not match", "project command skipped by default", "missing configuration reported as not run"],
  }, null, 2));
} finally {
  rmSync(root, { recursive: true, force: true });
}
