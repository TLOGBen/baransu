#!/usr/bin/env python3
import runpy
from pathlib import Path

PACKAGED = (
    Path(__file__).resolve().parent.parent
    / "verify_geometry.py"
)

if __name__ == "__main__":
    runpy.run_path(str(PACKAGED), run_name="__main__")
