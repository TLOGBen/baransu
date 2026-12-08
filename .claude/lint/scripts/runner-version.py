import re
import subprocess
import sys
from pathlib import Path

COPIES = [
    "plugins/baransu/skills/_shared/scripts/verify-run.py",
    "codex/plugins/baransu/skills/_shared/scripts/verify-run.py",
    ".claude/verify/run.py",
]


def norm(b):
    return b.replace(b"\r\n", b"\n")


def version(b):
    m = re.search(rb'^VERSION = "([^"]+)"', b, re.M)
    return m.group(1).decode() if m else None


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    bad = []
    now = {c: norm(Path(c).read_bytes()) for c in COPIES if Path(c).is_file()}
    template = now.get(COPIES[0])
    for c, b in now.items():
        if b != template:
            bad.append(f"{c} 跟 {COPIES[0]} 內容不同：三份執行器要一模一樣")
    head = subprocess.run(["git", "show", f"HEAD:{COPIES[0]}"], capture_output=True)
    if head.returncode == 0 and template is not None:
        before = norm(head.stdout)
        if before != template and version(before) == version(template):
            bad.append(f"執行器改了，VERSION 還是 {version(template)}：專案裡的副本只看 VERSION 決定要不要整份換新，不升就拿不到這次的修改")
    for line in bad:
        print(line)
    return 1 if bad else 0


sys.exit(main())
