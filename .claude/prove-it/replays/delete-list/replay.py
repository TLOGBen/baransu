import json
import os
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
WIN = os.name == "nt"
FILES = ["a.txt", "b.txt", "a b.txt", "it's.txt", "a[1].txt", "a1.txt", ".hidden.txt", ".dot", "1.log", "2.log", "C.TXT",
         "sub/x.txt", "sub/y.txt", "sub/.z", "sub2/x.txt", "-weird", "keep/deep/x.txt"]
SH = r'''exec 9>"$1"; HERE="$2"; unset NOPE S
command -v cygpath >/dev/null && cygpath -m /tmp >&9
say() { local x; printf '%s' "$PWD" >&9; for x in "$@"; do printf '\037%s' "$x" >&9; done; printf '\036' >&9; }
rm() { say "$@"; }
mv() { say "${@:1:$#-1}"; }
for form in "$3"/*; do
  printf '\035%s\036' "${form##*/}" >&9
  ( cd "$HERE"; . "$form" ) >/dev/null 2>&1 </dev/null
done
'''
PS = r'''$WhatIfPreference = $true
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$here = $args[0]; $env:HERE = $here
foreach ($form in [IO.Directory]::GetFiles($args[1])) {
  [Console]::Out.WriteLine('=== ' + [IO.Path]::GetFileNameWithoutExtension($form))
  Set-Location -LiteralPath $here
  . $form 2>$null | Out-Null
}
'''


class Trouble(Exception):
    pass


def run(argv, **kw):
    r = subprocess.run(argv, capture_output=True, timeout=100, **kw)
    if r.returncode:
        raise Trouble(f"{Path(argv[0]).name} exited {r.returncode}: {r.stderr.decode('utf-8', 'replace')[:300]}")
    return r.stdout.decode("utf-8", "replace")


def forms(name):
    lines = (HERE / name).read_text("utf-8").splitlines()
    return [(x[0], x[2:].replace("⏎", "\n")) for x in lines if x and (WIN or not re.search(r"\\\w|/c/", x))]


def whole(base, path, tmp):
    p = path.replace("\\", "/") if WIN else path
    if WIN:
        p = re.sub(r"^/([A-Za-z])(?=/|$)", lambda m: m.group(1).upper() + ":", re.sub(r"^/tmp(?=/|$)", lambda m: tmp, p))
    if not re.match(r"(?:[A-Za-z]:)?/", p):
        p = f"{base}/{p}"
    drive = re.match(r"[A-Za-z]:|", p).group()
    return drive.upper() + posixpath.normpath(p[len(drive):] or "/").replace("//", "/")


def fresh(at):
    for f in FILES:
        (at / f).parent.mkdir(parents=True, exist_ok=True)
        (at / f).write_text("x", "utf-8")
    return at


def write_forms(at, some, tail=""):
    at.mkdir()
    for k, (_, text) in enumerate(some):
        (at / f"{k:03}{tail}").write_text(text + "\n", "utf-8", newline="\n")
    return at


def bash_says(bash, tmp, files, some):
    script = tmp / "sh.sh"
    script.write_text(SH, "utf-8", newline="\n")
    out = tmp / "sh.out"
    run([bash, "--norc", "--noprofile", script.as_posix(), out.as_posix(), files.as_posix(), write_forms(tmp / "sh", some).as_posix()])
    head, *blocks = out.read_bytes().decode("utf-8").split("\x1d")
    said = {}
    for block in blocks:
        name, *calls = block.split("\x1e")
        paths = []
        for where, *words in (c.split("\x1f") for c in calls if c):
            stop = words.index("--") if "--" in words else len(words)
            base = whole("", where, head.strip())
            paths += [whole(base, w, head.strip()) for i, w in enumerate(words) if w and (i > stop or not w.startswith("-"))]
        said[int(name)] = paths
    return said


def pwsh_says(pwsh, tmp, files, some):
    script = tmp / "ps.ps1"
    script.write_text(PS, "utf-8")
    said, now = {}, []
    for line in run([pwsh, "-NoProfile", "-NonInteractive", "-File", str(script), str(files), str(write_forms(tmp / "ps", some, ".ps1"))]).splitlines():
        if line.startswith("=== "):
            now = said.setdefault(int(line[4:]), [])
        elif m := re.search(r'"([^"]*(?:[A-Za-z]:\\|/)[^"]*)"', line):
            now.append(whole("", re.sub(r"^[^:]*: (.*?) [^ :]*: (?:[A-Za-z]:\\|/).*$", r"\1", m.group(1)), ""))
    return said


def really(bash, tmp, k, text):
    at = fresh(tmp / f"real{k}")
    run([bash, "--norc", "--noprofile", "-c", text], cwd=at)
    return [f for f in FILES if not (at / f).exists()]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    tmp = Path(tempfile.mkdtemp(prefix="delete-list-")).resolve()
    try:
        files = fresh(tmp / "files")
        core = Path(run([shutil.which("git"), "--exec-path"]).strip())
        bash = str(core.parents[2] / "bin" / "bash.exe") if WIN else shutil.which("bash")
        pwsh = shutil.which("pwsh")
        sh, ps = forms("sh.txt"), forms("ps.txt") if pwsh else []
        ask = [[*x, "sh"] for x in sh] + [[*x, "ps"] for x in ps]
        (tmp / "ask.json").write_text(json.dumps([[text, files.as_posix(), d] for _, text, d in ask]), "utf-8")
        with ThreadPoolExecutor() as pool:
            by_bash = pool.submit(bash_says, bash, tmp, files, [(m, "true" if m == "!" else t) for m, t in sh])
            by_pwsh = pool.submit(pwsh_says, pwsh, tmp, files, ps) if ps else None
            gone = {k: pool.submit(really, bash, tmp, k, t) for k, (m, t) in enumerate(sh) if m == "!"}
            listed = json.loads(run([shutil.which("node"), "--no-warnings", str(HERE / "read.mjs"), str(tmp / "ask.json")], env={**os.environ, "HERE": str(files)}))
            said = [by_bash.result()[k] for k in range(len(sh))] + ([by_pwsh.result()[k] for k in range(len(ps))] if ps else [])
            gone = {k: v.result() for k, v in gone.items()}
    except (Trouble, OSError, subprocess.TimeoutExpired, KeyError) as e:
        print(f"stale: {e}")
        return 2
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    reds = []
    short = lambda xs: [x.replace(files.as_posix() + "/", "") for x in sorted(xs)]
    for k, ((mark, text, shell), has) in enumerate(zip(ask, listed)):
        real = Counter(x.lower() if shell == "ps" else x for x in said[k])
        mine = Counter(x.lower() if shell == "ps" else x for x in (whole("", p, "") for p in has["paths"]))
        fits = {
            "=": mine == real and not has["unknown"],
            "+": not real - mine and mine != real and not has["unknown"],
            "?": bool(has["unknown"]) and not mine,
            "!": sorted(gone.get(k, [])) == sorted(x.strip() for x in has["lines"] if x.startswith("  ")),
        }[mark]
        if not fits or ((real or gone.get(k)) and not has["lines"]):
            reds.append(f"red {shell} {text!r}: the shell touches {gone.get(k) or short(said[k])}, the list says {has['lines']}")
    print("\n".join(reds) or f"ok: {len(sh)} ways in bash and {len(ps)} in PowerShell, the list says what the shell touches")
    return 1 if reds else 0


if __name__ == "__main__":
    sys.exit(main())
