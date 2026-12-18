import re
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
QUICK = ["tools", "subs", "turns", "all-quiet", "subs-quiet-end", "subs-cancel-end", "subs-end-keeps", "all-sub-outlives",
         "subs-shared-outbox", "tools-no-lock", "tools-no-reclaim"]

def main():
    p = subprocess.run([sys.executable, "check.py", *QUICK], cwd=HERE, capture_output=True, text=True,
                       encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL)
    out = p.stdout + p.stderr
    print("\n".join(re.sub(r"\s+\d+(\.\d+)?s$", "", x) for x in out.splitlines()))
    if p.returncode == 0:
        return 0
    trouble = re.search(r"got=(error|timeout)\b|refused|Traceback", out)
    return 2 if trouble or "SOME RUNS NOT AS EXPECTED" not in out else 1

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"judge crashed: {type(e).__name__}: {e}")
        sys.exit(2)
