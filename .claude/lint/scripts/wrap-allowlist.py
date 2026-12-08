import re
import sys
from pathlib import Path

COPIES = ["plugins/baransu/skills/wrap/SKILL.md", "codex/plugins/baransu/skills/wrap/SKILL.md"]


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    bad = []
    for c in COPIES:
        text = Path(c).read_text("utf-8")
        step1 = re.search(r'^ARCHIVE_DIRS="([^"]*)"', text, re.M)
        step2 = re.search(r"\*\*Archive allowlist\*\*[^:]*:\s*([^.]*)\.", text)
        if not step1 or not step2:
            bad.append(f"{c}：找不到 Step 1 的 ARCHIVE_DIRS 或 Step 2 的 Archive allowlist")
            continue
        a = step1.group(1).split()
        b = re.findall(r"`([^`]+)`", step2.group(1))
        if a != b:
            bad.append(f"{c}：Step 1 ARCHIVE_DIRS {a} 和 Step 2 allowlist {b} 不同（要同樣的目錄、同樣的順序）")
    for line in bad:
        print(line)
    return 1 if bad else 0


sys.exit(main())
