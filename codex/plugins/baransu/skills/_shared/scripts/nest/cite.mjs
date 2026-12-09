#!/usr/bin/env node
import fs from "node:fs";

const item = JSON.parse(fs.readFileSync(0, "utf8"));
const flat = (s) => String(s).replace(/\s+/g, " ").trim();
const problems = [];
for (const c of item.cites ?? []) {
  if (!fs.existsSync(c.file) || !fs.statSync(c.file).isFile()) {
    problems.push(`${c.file} is not a file of this project`);
    continue;
  }
  const lines = fs.readFileSync(c.file, "utf8").split("\n");
  if (c.line < 1 || c.line > lines.length) {
    problems.push(`${c.file} has ${lines.length} lines, not a line ${c.line}`);
    continue;
  }
  const near = flat(lines.slice(Math.max(0, c.line - 3), c.line + 2).join(" "));
  if (!near.includes(flat(c.quote))) {
    const at = lines.findIndex((l, i) => flat(lines.slice(i, i + 3).join(" ")).includes(flat(c.quote)));
    problems.push(`${c.file}:${c.line} does not hold the quote ${JSON.stringify(flat(c.quote).slice(0, 80))}${at >= 0 ? ` (it is near line ${at + 1})` : " (it is nowhere in the file: copy it from the file)"}`);
  }
}
if (problems.length) {
  process.stdout.write(problems.join("; ") + "\n");
  process.exit(1);
}
