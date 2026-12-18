import os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

HERE = Path(__file__).resolve().parent
TIME_LIMIT = 120
BUDGET = 420
XMX = "-Xmx3g"

DESIGN = dict(PostOrder='"outfirst"', MainOrder='"outfirst"', TurnBy='"step"', SharedOutbox="FALSE", DropNotes="FALSE",
              GiveUpDeny="FALSE", GiveUpOn="TRUE", MaxKills="1", Stalls="0", WriteGuard="TRUE", SubCancel="FALSE",
              HoldLimit="1", LockOn="TRUE", Reclaim="TRUE", Part='"all"',
              ReapStall="FALSE", Late="0", Deadline="TRUE", EndClears="TRUE", SubOutlives="FALSE")
TOOLS = {**DESIGN, "Part": '"tools"'}
TURNS = {**DESIGN, "Part": '"turns"'}
SUBS = {**DESIGN, "Part": '"subs"'}
B = {"PostOrder": '"writefirst"'}
QUIET = {"GiveUpOn": "FALSE", "MaxKills": "0"}
BASE = ["A1", "A2", "A3", "A5", "A6", "O1w", "O2", "T1", "T2"]
ALL = BASE + ["A4", "O1a", "A2Strict", "T1Strict", "E1"]

RUNS = {
    "all-quiet":          ({**DESIGN, **QUIET}, ALL, "held"),
    "all-quiet-B":        ({**DESIGN, **QUIET, **B}, ALL, "held"),
    "tools":              (TOOLS, BASE, "held"),
    "tools-B":            ({**TOOLS, **B}, BASE + ["O1a"], "held"),
    "tools-A-o1a":        (TOOLS, ["O1a"], "O1a"),
    "tools-a4-kill":      ({**TOOLS, "GiveUpOn": "FALSE"}, ["A4"], "A4"),
    "tools-a2-tight":     (TOOLS, ["A2Strict"], "A2Strict"),
    "subs":               (SUBS, BASE, "held"),
    "subs-B":             ({**SUBS, **B}, BASE + ["O1a"], "held"),
    "subs-cancel":        ({**SUBS, "SubCancel": "TRUE"}, BASE, "held"),
    "subs-quiet-end":     ({**SUBS, **QUIET}, BASE + ["E1"], "held"),
    "subs-cancel-end":    ({**SUBS, **QUIET, "SubCancel": "TRUE"}, BASE + ["E1"], "held"),
    "subs-end-keeps":     ({**SUBS, **QUIET, "EndClears": "FALSE"}, ["E1"], "E1"),
    "all-sub-outlives":   ({**DESIGN, **QUIET, "SubOutlives": "TRUE"}, ["O1w"], "O1w"),
    "tools-no-lock":      ({**TOOLS, "LockOn": "FALSE"}, ["A1"], "A1"),
    "tools-no-reclaim":   ({**TOOLS, "Reclaim": "FALSE"}, ["A6"], "A6"),
    "tools-giveup-deny":  ({**TOOLS, "GiveUpDeny": "TRUE"}, ["A5"], "A5"),
    "subs-shared-outbox": ({**SUBS, **QUIET, "SharedOutbox": "TRUE"}, ["O2"], "O2"),
    "tools-drop-notes":   ({**TOOLS, **QUIET, "DropNotes": "TRUE"}, ["O1w"], "O1w"),
    "tools-stall":        ({**TOOLS, "Stalls": "1"}, BASE, "held"),
    "tools-B-stall":      ({**TOOLS, **B, "Stalls": "1"}, BASE + ["O1a"], "held"),
    "tools-stall-noguard": ({**TOOLS, "Stalls": "1", "WriteGuard": "FALSE"}, ["A1"], "A1"),
    "tools-2-kills":      ({**TOOLS, "MaxKills": "2"}, BASE, "held"),
    "tools-B-2-kills":    ({**TOOLS, **B, "MaxKills": "2"}, BASE + ["O1a"], "held"),
    "turns":              (TURNS, BASE, "held"),
    "turns-t1-tight":     (TURNS, ["T1Strict"], "T1Strict"),
    "turns-write-first":  ({**TURNS, "MainOrder": '"writefirst"'}, ["A3"], "A3"),
    "turns-by-continue":  ({**TURNS, **QUIET, "TurnBy": '"cont"'}, ["T1"], "T1"),
    "turns-by-invnum":    ({**TURNS, "TurnBy": '"invnum"'}, ["T2"], "T2"),
    "turns-stall":        ({**TURNS, "Stalls": "1"}, BASE, "held"),
    "turns-2-kills":      ({**TURNS, "MaxKills": "2"}, BASE, "held"),
    "tools-reap-stall":   ({**TOOLS, "ReapStall": "TRUE"}, ["A1"], "A1"),
    "tools-late":         ({**TOOLS, "Late": "1"}, BASE, "held"),
    "subs-late":          ({**SUBS, "Late": "1"}, BASE, "held"),
    "turns-late":         ({**TURNS, "Late": "1"}, BASE, "held"),
    "turns-late-nodeadline": ({**TURNS, "Late": "1", "Deadline": "FALSE"}, ["A3"], "A3"),
    "all-late-nodeadline": ({**DESIGN, **QUIET, "Late": "1", "Deadline": "FALSE"}, ["O1w"], "O1w"),
}
def cfg(consts, invs):
    lines = ["SPECIFICATION Spec", "CONSTANTS"]
    lines += [f"  {k} = {v}" for k, v in consts.items()]
    lines += [f"INVARIANT {i}" for i in invs]
    return "\n".join(lines) + "\n"

def run(name):
    consts, invs, expected = RUNS[name]
    work = Path(tempfile.mkdtemp(prefix=f"agy-lint-{name}-"))
    try:
        for f in ("AgyHooks.tla", "AgyRules.tla"):
            shutil.copy(HERE / f, work / f)
        (work / "AgyHooks.cfg").write_text(cfg(consts, invs), encoding="ascii")
        env = {**os.environ, "JAVA_TOOL_OPTIONS": XMX}
        t0 = time.time()
        p = subprocess.Popen(
            ["tlc", "-deadlock", "-workers", "1", "-metadir", str(work / "meta"), "-config", "AgyHooks.cfg", "AgyHooks.tla"],
            cwd=work, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, shell=(os.name == "nt"),
        )
        try:
            out, _ = p.communicate(timeout=TIME_LIMIT)
        except subprocess.TimeoutExpired:
            if os.name == "nt":
                subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
            else:
                p.kill()
            p.communicate()
            return name, expected, "timeout", "-", time.time() - t0, ""
        secs = time.time() - t0
        m = re.findall(r"([\d,]+) distinct states found", out)
        states = m[-1] if m else "?"
        v = re.search(r"Invariant (\w+) is violated", out)
        if v:
            got = v.group(1)
        elif "No error has been found" in out:
            got = "held"
        else:
            got = "error"
        trace = out if got != "held" else ""
        return name, expected, got, states, secs, trace
    finally:
        shutil.rmtree(work, ignore_errors=True)

def main():
    names = sys.argv[1:] or list(RUNS)
    start = time.time()
    ok = True
    for n in names:
        if time.time() - start > BUDGET:
            print(f"{n}: refused, budget {BUDGET}s spent")
            ok = False
            continue
        name, exp, got, states, secs, trace = run(n)
        mark = "OK " if got == exp else "BAD"
        ok &= got == exp
        print(f"{mark} {name:18} expected={exp:9} got={got:9} states={states:>10} {secs:6.1f}s", flush=True)
        if got == "error":
            print(trace[-3000:])
        if got not in ("held", "timeout", "error"):
            (HERE / "traces").mkdir(exist_ok=True)
            (HERE / "traces" / f"{name}.txt").write_text(trace, encoding="utf-8")
    print("all as expected" if ok else "SOME RUNS NOT AS EXPECTED")
    sys.exit(0 if ok else 1)

if __name__ == "__main__":
    main()
