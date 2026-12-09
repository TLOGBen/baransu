import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
BUDGET_SECONDS = 2400
HEAP = "-Xmx3g"

INV = ["TypeOK", "R1", "R2", "R4", "R5", "R7", "R8", "R12"]
ACT = ["R3", "R6", "R9", "R10", "R15"]

FIVE = '{"f1", "f2", "g1", "g2", "d1"}'
THREE = '{"f1", "g2", "d1"}'

SCOPES = {
    "two": ('{"c1", "c2"}', THREE, 4, 2),
    "one": ('{"c1"}', FIVE, 5, 2),
    "live": ('{"c1"}', THREE, 5, 2),
    "tight": ('{"c1"}', THREE, 2, 2),
    "calm1": ('{"c1"}', FIVE, 4, 1),
    "calm1short": ('{"c1"}', FIVE, 3, 1),
    "calm2": ('{"c1", "c2"}', THREE, 8, 1),
    "calm2short": ('{"c1", "c2"}', THREE, 6, 1),
    "calm2seven": ('{"c1", "c2"}', THREE, 7, 1),
    "guards": ('{"c1", "c2"}', '{"f1", "g2", "g3"}', 4, 1),
    "cross": ('{"c1", "c2"}', '{"f1", "f2", "g1"}', 4, 1),
}

RUNS = {
    "safety-one": ("one", "Spec", INV, ACT, "none", 0, 300, "Q1 R1-R10, R12: one cell, five units"),
    "safety-two": ("two", "Spec", INV, ACT, "none", 0, 900, "Q1 R1-R10, R12: two cells, three units"),
    "live": ("live", "LiveSpec", [], ["R11", "R12live"], "none", 0, 600, "Q1 R11, R12: ends, holds released"),
    "live-tight": ("tight", "LiveSpec", [], ["R11", "R12live"], "none", 0, 300, "Q4 R11 with too few eggs, no strike rule"),
    "goal-achieve": ("one", "Spec", ["R13goal"], [], "none", 12, 120, "Q2 R13 achieved is reachable"),
    "goal-resume": ("one", "Spec", ["R14goal"], [], "none", 12, 300, "Q2 R14 a taken-over nest achieves without redoing"),
    "must-one": ("calm1", "CalmSpec", [], ["R13must"], "calm", 0, 300, "Q5 R13 with 4 eggs a cell and normal units it always achieves: one cell"),
    "must-two": ("calm2", "CalmSpec", [], ["R13must"], "calm", 0, 600, "Q5 the same, two cells"),
    "must-two-tight": ("calm2short", "CalmSpec", [], ["R13must"], "calm", 13, 300, "Q5 two cells, three units: with 6 eggs it can die (7 are enough here)"),
    "must-tight": ("calm1short", "CalmSpec", [], ["R13must"], "calm", 13, 120, "Q5 one egg fewer and it can die"),
    "v-idleHatch": ("calm1", "CalmSpec", [], ["R13must"], "calmIdleHatch", 13, 120, "Q5 without assigning at hatch it can die with normal units"),
    "safety-guards": ("guards", "Spec", INV, ACT, "none", 0, 300, "Q1 R1: two cells, two guards of one harness"),
    "v-noClaimCheck-cell": ("cross", "Spec", ["R1"], [], "noClaimCheck", 12, 120, "R1 can say no (two foragers, one cell)"),
    "v-noClaimCheck-claim": ("guards", "Spec", ["R1"], [], "noClaimCheck", 12, 120, "R1 can say no (two guards, one claim)"),
    "v-twoThings": ("two", "Spec", ["R2"], [], "twoThings", 12, 120, "R2 can say no"),
    "v-noFence": ("one", "Spec", [], ["R3"], "noFence", 13, 120, "R3 can say no (dead unit writes)"),
    "v-keepOldUnits": ("one", "Spec", [], ["R3"], "keepOldUnits", 13, 120, "R3 can say no (old generation writes)"),
    "v-noBudget": ("one", "Spec", ["R4"], [], "noBudget", 12, 120, "R4 can say no"),
    "v-achieveEarly": ("one", "Spec", ["R5"], [], "achieveEarly", 12, 120, "R5 can say no"),
    "v-wipeOnTakeover": ("one", "Spec", [], ["R6"], "wipeOnTakeover", 13, 120, "R6 can say no"),
    "safety-cross": ("cross", "Spec", INV, ACT, "none", 0, 300, "Q1 R7: two cells, two authors, one guard"),
    "v-sameHarness": ("cross", "Spec", ["R7"], [], "sameHarness", 12, 120, "R7 can say no"),
    "v-disagreeConfirms": ("one", "Spec", ["R8"], [], "disagreeConfirms", 12, 120, "R8 can say no (disagreement)"),
    "v-unsureConfirms": ("one", "Spec", ["R8"], [], "unsureConfirms", 12, 120, "R8 can say no (author unsure)"),
    "v-hatchAfterAchieve": ("one", "Spec", [], ["R9"], "hatchAfterAchieve", 13, 120, "R9 can say no"),
    "v-guardWritesPrec": ("one", "Spec", [], ["R10"], "guardWritesPrec", 13, 120, "R10 can say no"),
    "v-noReap": ("live", "LiveSpec", [], ["R11"], "noReap", 13, 300, "R11 can say no"),
    "must-loose-one": ("calm1", "CalmSpec", [], ["R13must"], "calmLoose", 0, 300, "Q6 units may leave after any one thing: 4 eggs a cell still always achieves, one cell"),
    "must-loose-two": ("calm2", "CalmSpec", [], ["R13must"], "calmLoose", 0, 300, "Q6 the same, two cells, 8 eggs"),
    "must-loose-two-tight": ("calm2seven", "CalmSpec", [], ["R13must"], "calmLoose", 13, 300, "Q6 two cells, 7 eggs: it can die"),
    "v-noRecheck": ("one", "Spec", [], ["R15"], "noRecheck", 13, 120, "R15 can say no"),
    "v-noRelease": ("one", "Spec", ["R12"], [], "noRelease", 12, 120, "R12 can say no"),
    "v-noConclude": ("one", "Spec", ["R13goal"], [], "noConclude", 0, 120, "R13 goal is not reached without the conclude step"),
}
QUICK = ["safety-one", "v-noFence"]

def config(scope, spec, invariants, properties, variant):
    cells, units, eggs, maxgen = SCOPES[scope]
    lines = ["CONSTANTS",
             f"    Cells = {cells}",
             f"    Units = {units}",
             "    None = none",
             f"    Eggs = {eggs}",
             f"    MaxGen = {maxgen}",
             f'    Variant = "{variant}"',
             "    Caste <- CasteDef",
             "    Harness <- HarnessDef",
             "    Cost <- CostDef",
             f"SPECIFICATION {spec}"]
    lines += [f"INVARIANT {i}" for i in invariants]
    lines += [f"PROPERTY {p}" for p in properties]
    if variant == "noBudget":
        lines.append("CONSTRAINT SpentCap")
    lines.append("CHECK_DEADLOCK FALSE")
    return "\n".join(lines) + "\n"

def run(name):
    scope, spec, invariants, properties, variant, expect, limit, question = RUNS[name]
    work = Path(tempfile.mkdtemp(prefix=f"colony-{name}-"))
    for f in HERE.glob("*.tla"):
        shutil.copy(f, work)
    cfg = f"{name}.cfg"
    (work / cfg).write_text(config(scope, spec, invariants, properties, variant), encoding="ascii")
    env = dict(os.environ, JAVA_TOOL_OPTIONS=HEAP)
    tlc = shutil.which("tlc") or shutil.which("tlc.cmd")
    start = time.time()
    log = open(work / "tlc.out", "w", encoding="utf-8")
    p = subprocess.Popen([tlc, "-workers", "1", "-metadir", str(work / "meta"), "-config", cfg, "MC.tla"],
                         cwd=work, env=env, stdout=log, stderr=subprocess.STDOUT, text=True)
    try:
        code = p.wait(timeout=limit)
    except subprocess.TimeoutExpired:
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
        else:
            p.kill()
        p.wait()
        code = "timeout"
    log.close()
    out = (work / "tlc.out").read_text(encoding="utf-8", errors="replace")
    secs = time.time() - start
    found = re.findall(r"([\d,]+) distinct states found", out)
    states = found[-1] if found else "?"
    verdict = {0: "held", 11: "deadlock", 12: "violated (safety)", 13: "violated (liveness)"}.get(code, f"exit {code}")
    broke = re.findall(r"(?:Invariant|Action property|Temporal properties?) ?(\w+)? ?(?:is |were )?violated", out)
    ok = code == expect
    print(f"{'OK ' if ok else 'BAD'} {name:20} {verdict:20} states={states:>11} {secs:7.1f}s  {question}"
          f"{'  ' + ','.join(b for b in broke if b) if broke else ''}  ({work / 'tlc.out'})", flush=True)
    return ok

def main():
    args = sys.argv[1:]
    names = QUICK if args == ["quick"] else (args or list(RUNS))
    total = sum(RUNS[n][6] for n in names)
    if total > BUDGET_SECONDS:
        sys.exit(f"refused: the limits add up to {total}s, over the {BUDGET_SECONDS}s budget")
    results = [run(n) for n in names]
    sys.exit(0 if all(results) else 1)

if __name__ == "__main__":
    main()
