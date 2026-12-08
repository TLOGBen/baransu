#!/usr/bin/env python3
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

FILES_PER_FOLDER = 3
LINES_PER_FILE = 50

def keys(path: str) -> set[str]:
    def norm(p: str) -> str:
        return os.path.normcase(os.path.normpath(p))

    found = {norm(path)}
    try:
        found.add(norm(os.path.realpath(path)))
    except (OSError, ValueError):
        pass
    return found

def first_cwd(transcript: Path) -> str | None:
    try:
        with transcript.open(encoding="utf-8", errors="replace") as f:
            for _, line in zip(range(LINES_PER_FILE), f):
                try:
                    cwd = json.loads(line).get("cwd")
                except (ValueError, AttributeError):
                    continue
                if isinstance(cwd, str) and cwd:
                    return cwd
    except OSError:
        pass
    return None

def folder_cwds(root: Path) -> list[tuple[float, str, set[str]]]:
    out = []
    try:
        folders = [d for d in root.iterdir() if d.is_dir()]
    except OSError:
        return out
    for folder in folders:
        try:
            transcripts = sorted(
                ((t.stat().st_mtime, t) for t in folder.glob("*.jsonl")), reverse=True
            )[:FILES_PER_FOLDER]
        except OSError:
            continue
        cwd_keys: set[str] = set()
        for _, t in transcripts:
            cwd = first_cwd(t)
            if cwd:
                cwd_keys |= keys(cwd)
        if cwd_keys:
            out.append((transcripts[0][0], folder.name, cwd_keys))
    return out

def derived_name(path: str) -> str:
    return "".join(
        c if c.isascii() and c.isalnum() else ("--" if ord(c) > 0xFFFF else "-") for c in path
    )

def memory_folder_by_name(root: Path, path: str) -> str | None:
    want = os.path.normcase(derived_name(os.path.normpath(path)))
    try:
        for folder in root.iterdir():
            if os.path.normcase(folder.name) == want and (folder / "memory").is_dir():
                return folder.name
    except OSError:
        pass
    return None

def by_cwd(folders: list[tuple[float, str, set[str]]], path: str) -> str | None:
    matches = sorted((m for m in folders if m[2] & keys(path)), reverse=True)
    return matches[0][1] if matches else None

def main(argv: list[str]) -> int:
    args = argv[1:]
    memory = bool(args) and args[0] == "--memory"
    if memory:
        args = args[1:]
    if len(args) < 2:
        print("usage: find_project_dir.py [--memory] PROJECTS_ROOT PATH [PATH ...]", file=sys.stderr)
        return 2
    root = Path(args[0])
    folders = folder_cwds(root)
    for path in args[1:]:
        name = by_cwd(folders, path)
        if name:
            print(f"{name}\tcwd")
            return 0
        if memory:
            name = memory_folder_by_name(root, path)
            if name:
                print(f"{name}\tname")
                return 0
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
