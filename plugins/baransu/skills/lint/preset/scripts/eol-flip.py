import subprocess
import sys
from pathlib import Path

def style(b: bytes) -> str:
    crlf = b.count(b"\r\n")
    lf = b.count(b"\n")
    if lf == 0:
        return "none"
    if crlf == 0:
        return "LF"
    return "CRLF" if crlf == lf else "mixed"

def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    flipped = []
    for arg in sys.argv[1:]:
        f = Path(arg)
        if not f.is_file():
            continue
        r = subprocess.run(["git", "cat-file", "--filters", f"HEAD:./{f.name}"], cwd=f.parent if str(f.parent) else ".", capture_output=True)
        if r.returncode != 0:
            continue
        was, now = style(r.stdout), style(f.read_bytes())
        if was in ("LF", "CRLF") and now != "none" and now != was:
            flipped.append(f"{arg}：換行從 {was} 變成 {now}")
    for line in flipped:
        print(line)
    return 1 if flipped else 0

if __name__ == "__main__":
    sys.exit(main())
