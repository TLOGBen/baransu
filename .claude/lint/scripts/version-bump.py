import json
import re
import subprocess
import sys
from pathlib import Path

MANIFEST = "plugins/baransu/.claude-plugin/plugin.json"
MIRRORS = ["codex/plugins/baransu/.codex-plugin/plugin.json", ".claude-plugin/marketplace.json"]


def versions(text):
    return re.findall(r'"version"\s*:\s*"([^"]+)"', text)


def at_head(path):
    r = subprocess.run(["git", "show", f"HEAD:{path}"], capture_output=True)
    return r.stdout.decode("utf-8") if r.returncode == 0 else ""


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    now = json.loads(Path(MANIFEST).read_text("utf-8"))["version"]
    before = (versions(at_head(MANIFEST)) or [None])[0]
    problems = []
    if now == before:
        problems.append(f"plugins/ 或 codex/plugins/ 有改動，{MANIFEST} 的版本還是 {now}：升版（major 只在既有用法壞掉時、新功能 minor、修正 patch）")
    for m in MIRRORS:
        off = [v for v in versions(Path(m).read_text("utf-8")) if v != now]
        if off:
            problems.append(f"{m} 的版本 {off[0]} 跟 {MANIFEST} 的 {now} 不一致")
    if not re.search(rf"^## \[{re.escape(now)}\]", Path("CHANGELOG.md").read_text("utf-8"), re.M):
        problems.append(f"CHANGELOG.md 沒有 ## [{now}] 這一節")
    for p in problems:
        print(p)
    return 1 if problems else 0


sys.exit(main())
