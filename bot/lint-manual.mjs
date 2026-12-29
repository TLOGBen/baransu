import { readFileSync, realpathSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { createEngine, codexPorts, nodePorts, LINT_SOURCES_SHA256 } from "./lint-engine.mjs";

try {
  const { values } = parseArgs({
    options: { cwd: { type: "string" }, "allow-project-commands": { type: "boolean" } },
    allowPositionals: false,
  });
  if (!values.cwd) throw Error("--cwd is required");
  if (Number(process.versions.node.split(".")[0]) < 18) throw Error("Node 18+ is required");
  const cwd = realpathSync(values.cwd);
  if (!statSync(cwd).isDirectory()) throw Error("--cwd must be a directory");
  if (spawnSync("git", ["--version"], { stdio: "ignore" }).status !== 0) throw Error("Git is required");
  const ports = values["allow-project-commands"] ? codexPorts() : nodePorts({ host: "Baransu Bot", trusts: () => false });
  const h = { cwd, pluginRoot: fileURLToPath(new URL("../../..", import.meta.url)) };
  const config = await ports.config.load(h);
  if (!config) {
    console.log(JSON.stringify({ status: "not-run", reason: "No Baransu .claude/lint configuration found" }));
    process.exitCode = 2;
  } else {
    const engine = await createEngine(ports).ready(h);
    const result = await engine.skillPrompt({ skill: "lint", name: "baransu:lint", args: "" });
    if (!result || typeof result.text !== "string" || !result.text.trim()) throw Error("No lint report was returned");
    console.log(JSON.stringify({
      status: "report",
      engine: JSON.parse(readFileSync(new URL("../../../plugin.json", import.meta.url), "utf8")).version,
      engineSourceHash: LINT_SOURCES_SHA256,
      root: config.root,
      configuredChecksAfterTrustFilter: config.checks.length,
      projectCommandsUseOriginalCodexTrust: Boolean(values["allow-project-commands"]),
      configurationDiagnostics: config.problems.map(p => ({id:p.id,severity:p.severity,message:p.text})),
      report: result.text,
    }, null, 2));
  }
} catch (err) {
  console.log(JSON.stringify({ status: "not-run", reason: String(err.message || err) }));
  process.exitCode = 2;
}
