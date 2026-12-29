#!/usr/bin/env python3
from __future__ import annotations

import fnmatch
import hashlib
import json
import re
import sys
from pathlib import Path

DESCRIPTION = 'verify-codex-parity.py — 手動維護的 Codex 版與 Claude 版逐檔配對檢查。\n\nCodex 版（codex/plugins/baransu/）是手動維護的；本腳本只檢查「結構上沒有漏同步」：\n\n  1. plugins/baransu/skills/** 每個檔案在 codex/plugins/baransu/skills/** 有同路徑對應，\n     反之亦然；CODEX_ONLY 樣式（skill 內的 agents/openai.yaml 與 assets/icon-*.png）允許只存在於 Codex 版。\n  2. Claude 版 plugin.json 與 Codex 版 .codex-plugin/plugin.json 的 version 相同；Codex 版根目錄若有帶 agent-plugins $schema 的 plugin.json，要在自己的 extensions."com.openai".hooks 登記 hook（只有這樣 Codex 才會載入；0.175 起支援）。\n  3. Codex 版的 hooks/lint.mjs 第一行記的原始碼雜湊，等於 lint 引擎與各 adapter 現在的原始碼\n     （plugins/baransu/hooks/{engine,util,adapters/codex,adapters/process,adapters/agy}/ 的 .ts）；agy 版的 agy/lint.mjs 記同一個雜湊。\n     不等就是改了原始碼沒重跑 make codex-lint agy-lint。\n  4. 兩份登記檔（Codex 的 hooks/hooks.json、agy 的 hooks.json）裡呼叫 lint.mjs 的項目都登記了 timeout；adapter 靠它決定寫回期限。\n\n內容是否正確移植不在本腳本範圍；兩版可以不同的地方由 .claude/lint/sets/local/repo.toml 的 codex-* 檢查管。\n\n用法：\n  python3 scripts/verify-codex-parity.py                       # repo 預設路徑\n  python3 scripts/verify-codex-parity.py <claude-plugin> <codex-plugin>   # fixture 測試用\n  python3 scripts/verify-codex-parity.py --lint-hash           # 印出原始碼雜湊（make codex-lint 寫進 lint.mjs）\n\nExit：0 = 配對一致；1 = 有漂移（一次列出全部）；2 = 檔案無法解析。\n標準函式庫 only。\n'

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_CLAUDE = REPO_ROOT / "plugins" / "baransu"
DEFAULT_CODEX = REPO_ROOT / "codex" / "plugins" / "baransu"

IGNORED_PARTS = {"__pycache__", "node_modules", ".DS_Store"}
CODEX_ONLY = ("*/agents/openai.yaml", "*/assets/icon-*.png")

def skill_files(root: Path) -> set[str]:
    if not root.is_dir():
        return set()
    return {
        p.relative_to(root).as_posix()
        for p in root.rglob("*")
        if p.is_file() and not (IGNORED_PARTS & set(p.relative_to(root).parts))
    }

LINT_SOURCES = ("hooks/engine", "hooks/util", "hooks/adapters/codex", "hooks/adapters/process", "hooks/adapters/agy")
LINT_HASH = re.compile(r'LINT_SOURCES_SHA256 ?= ?"([0-9a-f]{64})"')

def lint_hash(claude_plugin: Path) -> str:
    h = hashlib.sha256()
    makefile = REPO_ROOT / "Makefile"
    if makefile.is_file():
        build = [l.strip() for l in makefile.read_text(encoding="utf-8").splitlines() if "esbuild@" in l]
        h.update("\n".join(build).encode() + b"\0")
    files = sorted(
        p for d in LINT_SOURCES for p in (claude_plugin / d).rglob("*.ts")
        if p.is_file() and not (IGNORED_PARTS & set(p.parts))
    )
    for p in files:
        h.update(p.relative_to(claude_plugin).as_posix().encode() + b"\0")
        h.update(p.read_bytes().replace(b"\r\n", b"\n") + b"\0")
    return h.hexdigest()

def read_version(manifest: Path) -> str | None:
    try:
        return json.loads(manifest.read_text(encoding="utf-8")).get("version")
    except (OSError, json.JSONDecodeError) as exc:
        print(f"無法解析 {manifest}：{exc}")
        sys.exit(2)

def drops_hooks(root_manifest: Path) -> bool:
    try:
        manifest = json.loads(root_manifest.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        print(f"無法解析 {root_manifest}：{exc}")
        sys.exit(2)
    if "agent-plugins.org" not in str(manifest.get("$schema")):
        return False
    extensions = manifest.get("extensions")
    openai = extensions.get("com.openai") if isinstance(extensions, dict) else None
    return not (isinstance(openai, dict) and openai.get("hooks"))

def check(claude_plugin: Path, codex_plugin: Path) -> list[str]:
    v: list[str] = []
    claude = skill_files(claude_plugin / "skills")
    codex = skill_files(codex_plugin / "skills")
    if not claude:
        v.append(f"Claude 版沒有 skills：{claude_plugin / 'skills'}")
    for rel in sorted(claude - codex):
        v.append(f"Codex 版缺檔：skills/{rel}")
    for rel in sorted(codex - claude):
        if not any(fnmatch.fnmatch(rel, pat) for pat in CODEX_ONLY):
            v.append(f"Codex 版多出（Claude 版沒有）：skills/{rel}")
    cv = read_version(claude_plugin / ".claude-plugin" / "plugin.json")
    root_manifest = codex_plugin / "plugin.json"
    if root_manifest.is_file() and drops_hooks(root_manifest):
        v.append('Codex 版根目錄的 plugin.json 帶 agent-plugins 的 $schema，卻沒有在 extensions."com.openai".hooks 登記 hook：Codex 不會載入 hooks/hooks.json，lint 不會跑')
    xv = read_version(codex_plugin / ".codex-plugin" / "plugin.json")
    if cv != xv:
        v.append(f"version 不一致：Claude {cv!r} vs Codex {xv!r}")
    bundles = (
        ("Codex 版 hooks/lint.mjs", codex_plugin / "hooks" / "lint.mjs", "hooks/adapters/codex", "make codex-lint"),
        ("agy 版 agy/lint.mjs", claude_plugin / "agy" / "lint.mjs", "hooks/adapters/agy", "make agy-lint"),
    )
    for name, bundle, source, fix in bundles:
        if not (claude_plugin / source).is_dir():
            continue
        try:
            head = bundle.read_text(encoding="utf-8").split("\n", 1)[0]
        except OSError:
            head = ""
        m = LINT_HASH.search(head)
        if not m:
            v.append(f"{name} 不存在或沒有原始碼雜湊：跑 {fix}")
        elif m.group(1) != lint_hash(claude_plugin):
            v.append(f"{name} 和 lint 原始碼不一致：跑 {fix} 並 commit 結果")
    for registration in (codex_plugin / "hooks" / "hooks.json", claude_plugin / "hooks.json"):
        v.extend(untimed(registration))
    return v


def untimed(registration: Path) -> list[str]:
    if not registration.is_file():
        return []
    found: list[str] = []

    def walk(node, event: str) -> None:
        if isinstance(node, list):
            for n in node:
                walk(n, event)
        elif isinstance(node, dict):
            command = node.get("command")
            if isinstance(command, str):
                timeout = node.get("timeout")
                if "lint.mjs" in command and not (isinstance(timeout, (int, float)) and timeout > 0):
                    found.append(f"{registration} 的 {event} 沒有登記 timeout：adapter 讀不到宿主聽多久，這個事件的 lint 會整個不跑")
            else:
                for value in node.values():
                    walk(value, event)

    for group in json.loads(registration.read_text(encoding="utf-8")).values():
        if isinstance(group, dict):
            for event, entries in group.items():
                walk(entries, event)
    return found

def main(argv: list[str]) -> int:
    out = getattr(sys.stdout, "reconfigure", None)
    if out:
        out(encoding="utf-8")
    err = getattr(sys.stderr, "reconfigure", None)
    if err:
        err(encoding="utf-8")
    if argv[1:] == ["--lint-hash"]:
        print(lint_hash(DEFAULT_CLAUDE))
        return 0
    if len(argv) == 3:
        claude_plugin, codex_plugin = Path(argv[1]), Path(argv[2])
    elif len(argv) == 1:
        claude_plugin, codex_plugin = DEFAULT_CLAUDE, DEFAULT_CODEX
    else:
        print(DESCRIPTION)
        return 2
    violations = check(claude_plugin, codex_plugin)
    if violations:
        print("== CODEX PARITY DRIFT — sync the Codex copy by hand:")
        for line in violations:
            print(f"  {line}")
        return 1
    print("== codex parity OK (skills file pairing + version + lint bundle)")
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
