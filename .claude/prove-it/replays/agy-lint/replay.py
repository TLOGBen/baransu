import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
PLUGIN = ROOT / "plugins" / "baransu"
BUNDLE = PLUGIN / "agy" / "lint.mjs"
HOOKS = PLUGIN / "hooks.json"
FIXTURE = ROOT / ".claude" / "prove-it" / "fixtures" / "codex-lint" / "checks.toml"
COMMAND = "node ./agy/lint.mjs"
FIELDS = {"hookEventName", "conversationId", "rootConversationId", "cwd", "workspacePaths", "transcriptPath",
          "lastUserInput", "toolCall", "stepIdx", "result", "error", "terminationReason", "fullyIdle"}
CODE = re.compile(r"\b[A-Z]{2,3}-\d+\b")
MARK = re.compile(r"^([✖⚠⏸ℹ] [\w.-]+)：", re.M)
FILES = {"A.java": "class A {}\n", "notes.txt": "notes\n", "PLAN.md": "# Plan\n", "keep/x.txt": "x\n", "tmp.txt": "tmp\n"}
TALKS = {"main": "11111111-aaaa-4aaa-8aaa-000000000001", "sub": "22222222-bbbb-4bbb-8bbb-000000000002"}

class Stale(Exception):
    pass

def registered(hooks, event, tool):
    for entry in hooks.get("baransu-lint", {}).get(event, []):
        matcher = entry.get("matcher")
        if matcher and not (tool and re.search(matcher, tool)):
            continue
        for h in entry.get("hooks", [entry]):
            if h.get("command") == COMMAND:
                return True
            if "lint.mjs" in h.get("command", ""):
                raise Stale(f"hooks.json runs lint.mjs for {event} as {h.get('command')!r}, the replay expects {COMMAND!r}")
    return False

def fill(v, names):
    if isinstance(v, str):
        for k, s in names.items():
            v = v.replace("{" + k + "}", s)
        return v
    if isinstance(v, dict):
        return {k: fill(x, names) for k, x in v.items()}
    if isinstance(v, list):
        return [fill(x, names) for x in v]
    return v

def read_back(out):
    if not isinstance(out, dict):
        raise Stale(f"hook answered {out!r}, not one JSON object")
    injected = [s.get("systemMessage", {}).get("systemMessage", "") for s in out.get("injectSteps", [])]
    text = " ".join(str(x) for x in (out.get("reason"), *injected) if x)
    decision = out.get("decision") or ("inject" if injected else "none")
    return {"decision": decision, "codes": sorted(set(CODE.findall(text))), "marks": sorted(set(MARK.findall(text)))}

def state_of(data, proj):
    lint = data / "lint"
    saved = json.loads((lint / f"{TALKS['main']}.json").read_text("utf-8"))
    label = {v: k for k, v in TALKS.items()}
    talks = {label.get(k, k): {"calls": len(c.get("calls", {})), "outbox": len(c.get("outbox", []))}
             for k, c in saved.get("conversations", {}).items()}
    return {"conversations": talks, "held": len(saved.get("lint", {}).get("held", [])), "locks": len(list(lint.glob("*.lock")))}

def journey(spec, hooks, node, git):
    tmp = Path(tempfile.mkdtemp(prefix="agy-lint-replay-"))
    try:
        proj, data, home = tmp / "work" / "proj", tmp / "data", tmp / "home"
        for name, text in FILES.items():
            (proj / name).parent.mkdir(parents=True, exist_ok=True)
            (proj / name).write_text(text, "utf-8")
        sets = proj / ".claude" / "lint" / "sets" / "local"
        sets.mkdir(parents=True)
        shutil.copyfile(FIXTURE, sets / "checks.toml")
        (proj / ".claude" / "lint" / "config.toml").write_text('[[extends]]\nset = "sets/local/checks.toml"\n', "utf-8")
        subprocess.run([git, "init", "-q"], cwd=proj, check=True)
        settings = home / ".gemini" / "antigravity-cli"
        settings.mkdir(parents=True)
        trusted = {"exact": [str(proj)], "parent": [str(proj.parent)], "none": []}[spec.get("trusted", "none")]
        (settings / "settings.json").write_text(json.dumps({"trustedWorkspaces": trusted}), "utf-8")
        transcripts = {k: tmp / f"{k}.jsonl" for k in TALKS}
        names = {"cwd": str(proj), **TALKS, **{f"transcript:{k}": str(p) for k, p in transcripts.items()}}
        env = {**{k: v for k, v in os.environ.items() if k != "BARANSU_LINT_DEBUG"},
               "PLUGIN_ROOT": str(PLUGIN), "PLUGIN_DATA": str(data), "HOME": str(home), "USERPROFILE": str(home)}
        reds = []
        for n, step in enumerate(spec["steps"], 1):
            if "transcript" in step:
                with transcripts[step["transcript"]].open("a", encoding="utf-8") as f:
                    f.write(json.dumps(step["line"], ensure_ascii=False) + "\n")
                continue
            if "write" in step:
                (proj / step["write"]).write_text(step["text"], "utf-8")
                continue
            payload = fill(step["hook"], names)
            extra = set(payload) - FIELDS
            if extra:
                raise Stale(f"{spec['id']} step {n}: payload field the adapter does not read: {sorted(extra)}")
            event = payload.get("hookEventName")
            if not registered(hooks, event, (payload.get("toolCall") or {}).get("name")):
                got = {"decision": "not-run", "codes": [], "marks": []}
            else:
                r = subprocess.run([node, str(BUNDLE)], input=json.dumps(payload).encode("utf-8"), capture_output=True,
                                   cwd=proj, env=env, timeout=120)
                if r.returncode != 0:
                    raise Stale(f"{spec['id']} step {n}: hook exited {r.returncode}: {r.stderr.decode('utf-8', 'replace')[:300]}")
                try:
                    got = read_back(json.loads(r.stdout.decode("utf-8")))
                except json.JSONDecodeError:
                    raise Stale(f"{spec['id']} step {n}: hook printed no JSON: {r.stdout[:200]!r}")
            want = step["expect"]
            if got != want:
                reds.append(f"red {spec['id']} step {n} {event}: expected {json.dumps(want, ensure_ascii=False)}, got {json.dumps(got, ensure_ascii=False)}")
        if "state" in spec:
            got = state_of(data, proj)
            if got != spec["state"]:
                reds.append(f"red {spec['id']} state: expected {json.dumps(spec['state'])}, got {json.dumps(got)}")
        return reds
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

def main():
    sys.stdout.reconfigure(encoding="utf-8")
    node, git = shutil.which("node"), shutil.which("git")
    if not node or not git:
        print(f"stale: missing {'node' if not node else 'git'} on PATH")
        return 2
    for f in (BUNDLE, HOOKS, FIXTURE):
        if not f.is_file():
            print(f"stale: missing {f.relative_to(ROOT).as_posix()}")
            return 2
    try:
        hooks = json.loads(HOOKS.read_text("utf-8"))
        specs = [json.loads(p.read_text("utf-8")) for p in sorted((HERE / "journeys").glob("*.json"))]
    except json.JSONDecodeError as e:
        print(f"stale: malformed JSON: {e}")
        return 2
    only = set(sys.argv[1:])
    failed = False
    for spec in specs:
        if only and spec["id"] not in only:
            continue
        try:
            reds = journey(spec, hooks, node, git)
        except (Stale, KeyError, subprocess.SubprocessError) as e:
            print(f"stale {spec.get('id')}: {e}")
            return 2
        for line in reds:
            print(line)
        failed = failed or bool(reds)
        if not reds:
            print(f"ok {spec['id']}: {spec['promise']}")
    return 1 if failed else 0

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"judge crashed: {type(e).__name__}: {e}")
        sys.exit(2)
