import csv
import subprocess
from pathlib import Path

HERE = Path(__file__).parent
REPO = HERE.parents[3]

OVERRIDES = {
    "2574bc67": [("regression", 2), ("wrong-test", 2)],
    "59d7a3bb": [("wrong-test", 1)],
    "702156f4": [("wrong-test", 2), ("intent", 1)],
    "471de2e4": [("wrong-test", 1), ("intent", 1)],
    "0123fc1e": [("intent", 1)],
}

def git(*args):
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True, encoding="utf-8", check=True).stdout

def main():
    out = []
    for line in git("log", "--format=%h|%s", "b505b8ae~1", "--", "tests").splitlines():
        h, subject = line.split("|", 1)
        kind = subject.split(":", 1)[0].split("(", 1)[0].rstrip("!")
        if h in OVERRIDES:
            for cause, n in OVERRIDES[h]:
                out.append({"id": h, "turned_red_because": cause, "count": n, "source": subject[:80]})
            continue
        status = git("show", "--format=", "--name-status", h, "--", "tests").split()
        touched = sum(1 for s in status if s in {"M", "D"} or s.startswith("R"))
        cause = "original-bug" if kind == "test" or touched == 0 else "intent"
        out.append({"id": h, "turned_red_because": cause, "count": 1, "source": subject[:80]})
    out.append({"id": "kit-8.46.0", "turned_red_because": "intent", "count": 21, "source": "lint mod kit tests, 8.46.0 intent change"})
    with open(HERE / "tests.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["id", "turned_red_because", "count", "source"])
        w.writeheader()
        w.writerows(out)
    print(f"wrote {len(out)} rows")

if __name__ == "__main__":
    main()
