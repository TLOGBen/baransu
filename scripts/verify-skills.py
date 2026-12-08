#!/usr/bin/env python3
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
SKILLS_DIR = REPO_ROOT / "plugins" / "baransu" / "skills"
AGENTS_DIR = REPO_ROOT / "plugins" / "baransu" / "agents"
PLUGIN_MANIFEST = REPO_ROOT / "plugins" / "baransu" / ".claude-plugin" / "plugin.json"
MARKETPLACE_MANIFEST = REPO_ROOT / ".claude-plugin" / "marketplace.json"
CLAUDE_MD = REPO_ROOT / "CLAUDE.md"
CODEX_MANIFEST = REPO_ROOT / "codex" / "plugins" / "baransu" / ".codex-plugin" / "plugin.json"

BODY_LINE_ADVISORY_LIMIT = 500

NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
NAME_MAX = 64
DESCRIPTION_MAX = 1024
NAME_RESERVED_WORDS = ("anthropic", "claude")
XML_TAG_RE = re.compile(r"<[^>]+>")
LISTING_COMBINED_MAX = 1536
LISTING_TOTAL_ADVISORY = 7000
AGENT_IGNORED_KEYS = ("hooks", "mcpServers", "permissionMode")
FIRST_PERSON_RE = re.compile(r"^(?:I|I'm|I've|My|We|We're|Our)\b")

CONTRACT_KEYS = ("Outcome", "Done when", "Evidence", "Output")
AUTOMATION_KEY = "Automation"
CONTRACT_EXEMPT = ("huh", "sayagain")

LOOP_VALUE_RE = re.compile(r"\*\*Automation\*\*:[^\n]*\bloop=([a-z-]+)")
LOOP_ROW_CANON_RE = re.compile(
    r"^\|\s*/([a-z0-9-]+)\s*\|\s*`\.\./([a-z0-9-]+)/references/loop-pauses\.md`\s*\|\s*$"
)

REF_TOKEN_RE = re.compile(r"references/[^\s`'\"()\[\]{}<>,;|，。：、」（）]+")
REF_DEPRECATION_LINE_RE = re.compile(r"已廢除|已移除|deprecated|removed")

REMOVED_NAMES_RE = re.compile(
    r"\b(?:grade|triage|bridge|dev|full_review|seal-agent|seal-guard|style-reviewer|quality-reviewer|architecture-reviewer|security-reviewer|domain-reviewer)\b"
    r"|\B/(?:execute|contract|seal|book|design)\b(?!/)"
    r"|\bbaransu:(?:contract|seal|book|design)\b"
    r"|STATUS: sealed"
)
RESIDUE_SCAN_EXTS = {".md", ".py", ".json"}

RESIDUE_VENDORED_PREFIXES = (
    ("draw vendored diagram-design", "plugins/baransu/skills/draw/references/diagram/"),
    ("draw vendored diagram-design scripts", "plugins/baransu/skills/draw/scripts/diagram/"),
    ("draw vendored archify", "plugins/baransu/skills/draw/scripts/map/"),
    ("draw vendored archify refs", "plugins/baransu/skills/draw/references/map/"),
    ("draw vendored claude-animation", "plugins/baransu/skills/draw/scripts/hand-drawn/"),
    ("draw vendored claude-animation refs", "plugins/baransu/skills/draw/references/motion/hand-drawn/"),
    ("draw vendored anatomy", "plugins/baransu/skills/draw/scripts/anatomy/"),
    ("draw vendored anatomy collection", "plugins/baransu/skills/draw/references/mechanism/collection/"),
)

RESIDUE_WHITELIST = (
    ("shell 裝置路徑 /dev/*", None, re.compile(r"/dev/")),
    (".dev 網域外部 URL", None, re.compile(r"\.dev\b")),
    ("support-triage 一般詞", None, re.compile(r"support-triage")),
    ("color grade 攝影詞", None, re.compile(r"color grade")),
    ("可變字型 grade 軸", None, re.compile(r"\bgrade \(")),
    ("Codex CLI bridge 一般詞", None, re.compile(r"Codex CLI bridge")),
    ("draw 索引引用 vendored 標題 bridge / hop", "draw/references/INDEX.md", re.compile(r"bridge / hop")),
    ("draw 索引引用 vendored 標題 bridge / hop", "draw/references/index.json",
     re.compile(r"bridge / hop|^\s*\"bridge\",$")),
)

class Structural(Exception):
    pass

def parse_skill_md(path: Path):
    try:
        text = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise Structural(f"{path}: 無法讀取（{exc}）")

    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        raise Structural(f"{path}: 缺少 frontmatter 起始 '---'")
    end = next((i for i in range(1, len(lines)) if lines[i].strip() == "---"), None)
    if end is None:
        raise Structural(f"{path}: 缺少 frontmatter 結束 '---'")

    fm_lines = lines[1:end]
    body = lines[end + 1:]
    data: dict[str, str] = {}
    i = 0
    while i < len(fm_lines):
        line = fm_lines[i]
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            i += 1
            continue
        if line[0] in (" ", "\t"):
            i += 1
            continue
        m = re.match(r"^([A-Za-z0-9_-]+):\s*(.*)$", line)
        if m is None:
            raise Structural(f"{path}: frontmatter 第 {i + 2} 行無法解析：{line!r}")
        key, val = m.group(1), m.group(2).strip()
        if val in (">", "|", ">-", "|-", ">+", "|+"):
            block: list[str] = []
            i += 1
            while i < len(fm_lines) and (
                not fm_lines[i].strip() or fm_lines[i][0] in (" ", "\t")
            ):
                if fm_lines[i].strip():
                    block.append(fm_lines[i].strip())
                i += 1
            data[key] = " ".join(block)
            continue
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ("'", '"'):
            val = val[1:-1]
        data[key] = val
        i += 1
    return data, body

def check_frontmatter(skill: Path, fm: dict) -> list[str]:
    v = []
    name = fm.get("name", "")
    desc = fm.get("description", "")
    wtu = fm.get("when_to_use", "")
    if not name:
        v.append(f"{skill.name}: frontmatter 缺 name")
    else:
        if len(name) > NAME_MAX:
            v.append(f"{skill.name}: name 超過 {NAME_MAX} 字元（{len(name)}）")
        if not NAME_RE.match(name):
            v.append(f"{skill.name}: name 非小寫連字符格式：{name!r}")
        if name != skill.name:
            v.append(
                f"{skill.name}: frontmatter name ≠ 目錄名：{name!r} ≠ {skill.name!r}"
            )
        for word in NAME_RESERVED_WORDS:
            if word in name.lower():
                v.append(f"{skill.name}: name 含保留字 {word!r}（官方驗證拒收）")
    if not desc:
        v.append(f"{skill.name}: description 空白或缺漏")
    else:
        if len(desc) > DESCRIPTION_MAX:
            v.append(
                f"{skill.name}: description 超過 {DESCRIPTION_MAX} 字元（{len(desc)}）"
            )
        if FIRST_PERSON_RE.match(desc):
            v.append(f"{skill.name}: description 以第一人稱開頭（須第三人稱）")
    for field, value in (("description", desc), ("when_to_use", wtu)):
        m = XML_TAG_RE.search(value)
        if m:
            v.append(
                f"{skill.name}: {field} 含 XML tag：{m.group(0)!r}（官方驗證拒收）"
            )
    combined = len(desc) + len(wtu)
    if combined > LISTING_COMBINED_MAX:
        v.append(
            f"{skill.name}: description+when_to_use 合計 {combined} 字元 > "
            f"{LISTING_COMBINED_MAX}（listing 預算硬上限，v2.1.x 預設）"
        )
    return v

def check_references(skill: Path, body: list[str]) -> list[str]:
    v = []
    siblings = [d for d in skill.parent.iterdir() if d.is_dir()] if skill.parent.is_dir() else []
    seen: set[str] = set()
    for line in body:
        if REF_DEPRECATION_LINE_RE.search(line):
            continue
        for tok in REF_TOKEN_RE.findall(line):
            tok = tok.rstrip(".,:;")
            if any(c in tok for c in "{*$<") or tok == "references/" or tok in seen:
                continue
            seen.add(tok)
            exists_somewhere = any(
                (d / tok).is_dir() if tok.endswith("/") else (d / tok).exists()
                for d in [skill] + siblings
            )
            if not exists_somewhere:
                kind = "目錄" if tok.endswith("/") else "檔案"
                v.append(f"{skill.name}: SKILL.md 引用的{kind}不存在：{tok}")
    refs_dir = skill / "references"
    if refs_dir.is_dir():
        for p in refs_dir.rglob("references"):
            if p.is_dir():
                v.append(
                    f"{skill.name}: references/ 內巢狀 references/："
                    f"{p.relative_to(skill)}"
                )
    return v

def check_contract(skill: Path, body: list[str]) -> list[str]:
    idx = next(
        (i for i, l in enumerate(body) if l.strip() == "## Outcome Contract"), None
    )
    if idx is None:
        return [f"{skill.name}: SKILL.md 缺 '## Outcome Contract' 區塊"]
    section: list[str] = []
    for l in body[idx + 1:]:
        if l.startswith("## "):
            break
        section.append(l)
    v = []
    for key in CONTRACT_KEYS + (AUTOMATION_KEY,):
        pat = re.compile(r"^\s*-\s*\*\*" + re.escape(key) + r"\*\*:\s*(.*)$")
        hit = next((m for l in section if (m := pat.match(l))), None)
        if hit is None:
            v.append(f"{skill.name}: Outcome Contract 缺 '{key}' 行")
        elif not hit.group(1).strip():
            v.append(f"{skill.name}: Outcome Contract '{key}' 值為空")
    return v

def check_skill(skill: Path):
    skill_md = skill / "SKILL.md"
    if not skill_md.is_file():
        return [f"{skill.name}: 缺 SKILL.md"], 0, 0
    fm, body = parse_skill_md(skill_md)
    v = []
    v += check_frontmatter(skill, fm)
    v += check_references(skill, body)
    if skill.name not in CONTRACT_EXEMPT:
        v += check_contract(skill, body)
    listing = len(fm.get("description", "")) + len(fm.get("when_to_use", ""))
    return v, len(body), listing

def iter_residue_files():
    for base in ("plugins", "tests"):
        root = REPO_ROOT / base
        if not root.is_dir():
            continue
        for p in sorted(root.rglob("*")):
            if not p.is_file() or p.suffix not in RESIDUE_SCAN_EXTS:
                continue
            rel = p.relative_to(REPO_ROOT).as_posix()
            if "/__pycache__/" in rel or "/node_modules/" in rel:
                continue
            if base == "tests" and "/fixtures/" in rel:
                continue
            yield p
    for extra in ("CLAUDE.md", "README.md"):
        p = REPO_ROOT / extra
        if p.is_file():
            yield p
    if MARKETPLACE_MANIFEST.is_file():
        yield MARKETPLACE_MANIFEST

def line_whitelisted(rel: str, line: str):
    for label, suffix, pat in RESIDUE_WHITELIST:
        if suffix is not None and not rel.endswith(suffix):
            continue
        if pat.search(line):
            return label
    return None

def check_residue():
    v = []
    excluded: dict[str, int] = {}
    for path in iter_residue_files():
        rel = path.relative_to(REPO_ROOT).as_posix()
        vendored = next((lb for lb, pre in RESIDUE_VENDORED_PREFIXES if rel.startswith(pre)), None)
        if vendored is not None:
            excluded[vendored] = excluded.get(vendored, 0) + 1
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            raise Structural(f"{path}: 無法讀取（{exc}）")
        for n, line in enumerate(text.splitlines(), 1):
            m = REMOVED_NAMES_RE.search(line)
            if m is None:
                continue
            label = line_whitelisted(rel, line)
            if label is not None:
                excluded[label] = excluded.get(label, 0) + 1
            else:
                v.append(f"殘留：{rel}:{n}: '{m.group(0)}' → {line.strip()[:80]}")
    return v, excluded

def check_manifest_versions():
    versions = {}
    for path in (PLUGIN_MANIFEST, MARKETPLACE_MANIFEST):
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise Structural(f"{path}: 無法解析（{exc}）")
        if path is PLUGIN_MANIFEST:
            versions["plugin.json"] = doc.get("version")
        else:
            entry = next(
                (e for e in doc.get("plugins", []) if e.get("name") == "baransu"),
                {},
            )
            versions["marketplace.json"] = entry.get("version") or doc.get(
                "metadata", {}
            ).get("version")
    try:
        codex_doc = json.loads(CODEX_MANIFEST.read_text(encoding="utf-8"))
        versions["codex"] = codex_doc.get("version")
    except (OSError, json.JSONDecodeError) as exc:
        return [f"codex 鏡像 manifest 無法讀取（{CODEX_MANIFEST}: {exc}）"], None
    distinct = {repr(v) for v in versions.values()}
    if len(distinct) > 1:
        return [
            "三發行面 version 不一致："
            f"plugin.json={versions['plugin.json']!r} vs "
            f"marketplace.json={versions['marketplace.json']!r} vs "
            f"codex={versions['codex']!r}"
        ], None
    return [], versions["plugin.json"]

def check_agents(agents_dir: Path) -> list[str]:
    if not agents_dir.is_dir():
        raise Structural(f"{agents_dir}: agents 目錄不存在")
    v = []
    for path in sorted(agents_dir.glob("*.md")):
        fm, _ = parse_skill_md(path)
        for key in AGENT_IGNORED_KEYS:
            if key in fm:
                v.append(
                    f"{path.name}: agent frontmatter 含被靜默忽略欄位 {key!r}"
                    "（plugin agent 官方忽略 hooks/mcpServers/permissionMode）"
                )
    return v

def check_loop_pauses(skills_root: Path) -> list[str]:
    contract = skills_root / "_shared" / "loop-contract.md"
    try:
        contract_text = contract.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as exc:
        raise Structural(f"{contract}: 無法讀取（{exc}）")

    v: list[str] = []
    registered: set[str] = set()
    for n, line in enumerate(contract_text.splitlines(), 1):
        if "loop-pauses.md" not in line or not line.lstrip().startswith("|"):
            continue
        m = LOOP_ROW_CANON_RE.match(line.strip())
        if m is None:
            v.append(
                f"loop-contract.md:{n}: 註冊列格式不符 canonical "
                f"`| /<name> | ../<name>/references/loop-pauses.md |`：{line.strip()[:80]}"
            )
            continue
        row_name, path_name = m.group(1), m.group(2)
        if row_name != path_name:
            v.append(
                f"loop-contract.md:{n}: 註冊列 /{row_name} 與路徑技能名 "
                f"{path_name!r} 不一致"
            )
            continue
        registered.add(row_name)
        if not (skills_root / path_name / "references" / "loop-pauses.md").is_file():
            v.append(
                f"loop-contract.md:{n}: 註冊列 /{row_name} 指向不存在的檔案"
                f"（死鏈）：{path_name}/references/loop-pauses.md"
            )

    for skill in discover_skills(skills_root):
        skill_md = skill / "SKILL.md"
        if not skill_md.is_file():
            continue
        try:
            text = skill_md.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            raise Structural(f"{skill_md}: 無法讀取（{exc}）")
        m = LOOP_VALUE_RE.search(text)
        loop = m.group(1) if m else None
        has_file = (skill / "references" / "loop-pauses.md").is_file()
        required = loop in ("drivable", "assisted")
        if required and not has_file:
            v.append(
                f"{skill.name}: loop={loop} 但缺 references/loop-pauses.md"
                "（drivable/assisted 必須出貨 PAUSE 分類表）"
            )
        if required and skill.name not in registered:
            v.append(
                f"{skill.name}: loop={loop} 但 _shared/loop-contract.md §4 "
                "無註冊列"
            )
        if has_file and skill.name not in registered:
            v.append(
                f"{skill.name}: 出貨了 references/loop-pauses.md 但未在 "
                "_shared/loop-contract.md §4 註冊（孤兒檔）"
            )
    return v

def check_philosophy_anchors() -> list[str]:
    readme = REPO_ROOT / "README.md"
    try:
        text = readme.read_text(encoding="utf-8")
    except OSError as exc:
        raise Structural(f"{readme}: 無法讀取（{exc}）")
    lines = text.splitlines()
    try:
        start = next(i for i, l in enumerate(lines) if l.strip() == "## 核心理念")
    except StopIteration:
        return ["README.md 缺「## 核心理念」段（理念成文為 v2.1.0 驗收項）"]
    end = next(
        (i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")),
        len(lines),
    )
    v: list[str] = []
    rows = 0
    for line in lines[start:end]:
        s = line.strip()
        if not s.startswith("|"):
            continue
        if set(s.replace("|", "").strip()) <= {"-", " ", ":"}:
            continue
        cells = [c.strip() for c in s.strip("|").split("|")]
        if len(cells) < 3 or cells[0] in ("理念", ""):
            continue
        rows += 1
        anchors = re.findall(r"`([^`]+)`", s)
        paths = [a for a in anchors if "/" in a or a.endswith(".py") or a.endswith(".md")]
        if not paths:
            v.append(f"理念條「{cells[0]}」無機制錨點路徑（條款綁機制：無錨點不入冊）")
            continue
        if not any((REPO_ROOT / p).exists() for p in paths):
            v.append(f"理念條「{cells[0]}」錨點不存在於倉內：{paths}")
    if rows == 0:
        v.append("README「核心理念」段無理念表列（預期 ≥1 列、每列含機制錨點）")
    return v

SKILL_TABLE_ROW_RE = re.compile(r"^\|\s*`/([a-z0-9-]+)`\s*\|")

def check_skill_table(skills: list[Path]) -> list[str]:
    try:
        lines = CLAUDE_MD.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError) as exc:
        raise Structural(f"{CLAUDE_MD}: 無法讀取（{exc}）")
    start = next((i for i, l in enumerate(lines) if l.strip() == "## Skills"), None)
    if start is None:
        return ["CLAUDE.md 缺「## Skills」段（skill 表是技能清單的對照基準）"]
    listed: set[str] = set()
    for l in lines[start + 1:]:
        if l.startswith("## "):
            break
        m = SKILL_TABLE_ROW_RE.match(l.strip())
        if m:
            listed.add(m.group(1))
    on_disk = {d.name for d in skills}
    v = []
    for name in sorted(on_disk - listed):
        v.append(f"技能目錄 {name}/ 不在 CLAUDE.md skill 表")
    for name in sorted(listed - on_disk):
        v.append(f"CLAUDE.md skill 表列了 /{name}，但 plugins/baransu/skills/ 沒有這個目錄")
    return v

def discover_skills(root: Path) -> list[Path]:
    if not root.is_dir():
        raise Structural(f"{root}: 技能根目錄不存在")
    return sorted(
        d for d in root.iterdir() if d.is_dir() and d.name != "_shared"
    )

def main(argv: list[str]) -> int:
    agents_mode = len(argv) >= 3 and argv[1] == "--agents"
    loop_mode = len(argv) >= 3 and argv[1] == "--loop-registry"
    flag_mode = agents_mode or loop_mode
    repo_mode = len(argv) < 2
    skills_root = SKILLS_DIR if (repo_mode or flag_mode) else Path(argv[1]).resolve()

    violations: list[str] = []
    oversize: list[tuple[str, int]] = []
    listing_total = 0

    try:
        skills = [] if flag_mode else discover_skills(skills_root)

        if repo_mode:
            tv = check_skill_table(skills)
            violations += tv

        for skill in skills:
            sv, body_count, listing_chars = check_skill(skill)
            listing_total += listing_chars
            if sv:
                violations += sv
            else:
                print(f"✅ {skill.name} — frontmatter / references / 契約四行＋Automation 通過")
            if body_count > BODY_LINE_ADVISORY_LIMIT:
                oversize.append((skill.name, body_count))

        if agents_mode:
            violations += check_agents(Path(argv[2]).resolve())

        if loop_mode:
            violations += check_loop_pauses(Path(argv[2]).resolve())

        if repo_mode:
            rv, excluded = check_residue()
            violations += rv
            if not rv:
                detail = (
                    "、".join(f"{k} ×{n}" for k, n in sorted(excluded.items()))
                    or "無白名單命中"
                )
                print(f"✅ 殘留掃描（被裁名稱＋被裁指令）零功能命中；白名單排除：{detail}")
            mv, version = check_manifest_versions()
            violations += mv
            if not mv:
                print(f"✅ 三發行面 version 一致：{version}")
            pv = check_philosophy_anchors()
            violations += pv
            if not pv:
                print("✅ README 理念段逐條錨點存在（條款綁機制）")
            av = check_agents(AGENTS_DIR)
            violations += av
            if not av:
                print(
                    "✅ agents frontmatter 無被靜默忽略欄位"
                    "（hooks/mcpServers/permissionMode）"
                )
            lv = check_loop_pauses(SKILLS_DIR)
            violations += lv
            if not lv:
                print(
                    "✅ loop-pauses 註冊表完備"
                    "（drivable/assisted 檔案＋註冊列、無孤兒、無死鏈）"
                )
            if not tv:
                print(
                    f"✅ 技能目錄與 CLAUDE.md skill 表一致（{len(skills)} 個）"
                )

    except Structural as exc:
        print(f"STRUCTURAL: {exc}", file=sys.stderr)
        return 2

    for name, count in oversize:
        print(
            f"⚠️ ADVISORY（不影響 exit code）：{name}/SKILL.md 本文 "
            f"{count} 行 > {BODY_LINE_ADVISORY_LIMIT}（官方上限，列入瘦身清單）"
        )

    if repo_mode:
        print(
            f"listing 總量：description+when_to_use 合計 {listing_total} 字元"
            f"（警示門檻 {LISTING_TOTAL_ADVISORY}）"
        )
        if listing_total > LISTING_TOTAL_ADVISORY:
            print(
                f"⚠️ listing 預算警示（不影響 exit code）：總量 {listing_total} 字元 > "
                f"{LISTING_TOTAL_ADVISORY}（200k context 預設 1% ≈2,000 tokens；"
                "v2.1.x settings 可調）"
            )

    if violations:
        print(f"\n❌ 共 {len(violations)} 項違規：")
        for item in violations:
            print(f"  - {item}")
        return 1

    print("\nPASS: verify-skills 全部檢查通過")
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv))
