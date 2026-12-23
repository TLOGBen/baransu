import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
USAGE = "usage: python quick.py CONFIG.cfg MODULE.tla [CONFIG.cfg MODULE.tla ...]"

def judge(tlc, cfg, module):
    with tempfile.TemporaryDirectory(prefix="quick-", ignore_cleanup_errors=True) as tmp:
        work = Path(tmp)
        for f in HERE.glob("*.tla"):
            if "_TTrace_" not in f.name:
                shutil.copy(f, work / f.name)
        shutil.copy(HERE / cfg, work / cfg)
        p = subprocess.run(
            [tlc, "-workers", "4", "-deadlock", "-metadir", str(work / "meta"), "-config", cfg, module],
            cwd=work, env=dict(os.environ, JAVA_TOOL_OPTIONS="-Xmx3g"),
            capture_output=True, text=True, encoding="utf-8", errors="replace", stdin=subprocess.DEVNULL,
        )
    out = p.stdout + p.stderr
    if p.returncode == 0:
        states = re.findall(r"(\d+) distinct states found", out)
        print(f"{module} {cfg}: no error, {states[-1] if states else '?'} distinct states", flush=True)
        return 0
    print(f"{module} {cfg}:")
    print("\n".join(x for x in out.splitlines() if x.startswith("Error:")))
    print(out[-4000:], flush=True)
    return 1 if p.returncode in (12, 13) else 2

def main():
    args = sys.argv[1:]
    if not args or len(args) % 2:
        print(USAGE)
        return 2
    tlc = shutil.which("tlc.cmd") or shutil.which("tlc")
    if not tlc:
        print("missing on PATH: tlc")
        return 2
    codes = [judge(tlc, cfg, module) for cfg, module in zip(args[::2], args[1::2])]
    return 1 if 1 in codes else max(codes)

if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as e:
        print(f"judge crashed: {type(e).__name__}: {e}")
        sys.exit(2)
