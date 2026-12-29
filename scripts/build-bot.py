import hashlib
import json
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BOT = ROOT / "bot"
PLUGIN = ROOT / "codex/plugins/baransu"
SKILLS = PLUGIN / "skills"
BASE = "skills/baransu-bot"
DIST = ROOT / "dist"


def read(path):
    return path.read_text(encoding="utf-8")


def package():
    source = json.loads(read(PLUGIN / ".codex-plugin/plugin.json"))
    manifest = json.loads(read(BOT / "manifest.json"))
    manifest["version"] = source["version"]
    manifest["author"]["email"] = source["author"]["email"]
    files = {"plugin.json": json.dumps(manifest, ensure_ascii=False, indent=2)}
    guides = sorted(SKILLS.glob("*/SKILL.md"))
    names = {p.parent.name for p in guides}
    if not names or names != {p.parent.name for p in (ROOT / "plugins/baransu/skills").glob("*/SKILL.md")}:
        raise ValueError("Bot skill inventory differs from the plugin")

    index = []
    for guide in guides:
        name = guide.parent.name
        front = read(guide).split("---", 2)[1]
        if not re.fullmatch(r"[a-z0-9-]+", name) or f"name: {name}" not in front.splitlines():
            raise ValueError(f"Unexpected skill name in {guide}")
        description = json.loads(re.search(r"^description: (.+)$", front, re.M)[1])
        index.append(f"- /{name} — {description}")
        files[f"{BASE}/references/{name}/guide.md"] = read(guide)

    tracked = subprocess.check_output(
        ["git", "ls-files", "-z", "--", "*.md"], cwd=SKILLS
    ).decode().split("\0")
    for rel in filter(None, tracked):
        parts = rel.split("/")
        if parts[-1] == "SKILL.md" or set(parts) & {"scripts", "evals", "tests"}:
            continue
        if parts[0] in names | {"_shared"}:
            files[f"{BASE}/references/{rel}"] = read(SKILLS / rel)

    principles = read(ROOT / "AGENTS.md").split("## Where we are going, and how we choose", 1)[1].strip()
    contract = files[f"{BASE}/references/_shared/loop-contract.md"]
    scope = contract.split("## Scope", 1)[1].split("---", 1)[0].strip()
    if not principles or not scope or "## 2." not in contract:
        raise ValueError("Missing shared principles or decision boundaries")
    files[f"{BASE}/SKILL.md"] = "\n\n".join([
        read(BOT / "entry.md").strip(), principles, scope,
        f"## Baransu {source['version']}", "\n".join(index),
    ]) + "\n"

    bundle = read(PLUGIN / "hooks/lint.mjs").rstrip()
    start = 'main().catch(()=>answerOnce("{}"));'
    if not bundle.endswith(start) or bundle.count(start) != 1:
        raise ValueError("Codex lint entry changed. Check the manual adapter before publishing.")
    files[f"{BASE}/scripts/lint-engine.mjs"] = bundle[:-len(start)] + (
        "export { createEngine, codexPorts, nodePorts, LINT_SOURCES_SHA256 };\n"
    )
    for name in ("lint-manual.mjs", "lint-self-test.mjs"):
        files[f"{BASE}/scripts/{name}"] = read(BOT / name)
    return files, source["version"], len(names)


def main():
    files, version, count = package()
    DIST.mkdir(exist_ok=True)
    target = DIST / "baransu-bot.zip"
    with tempfile.TemporaryDirectory(dir=DIST) as temp:
        path = Path(temp) / target.name
        with zipfile.ZipFile(path, "w") as archive:
            for name, content in sorted(files.items()):
                archive.writestr(zipfile.ZipInfo(name), content.encode(), zipfile.ZIP_DEFLATED)
        with zipfile.ZipFile(path) as archive:
            if archive.testzip() or archive.namelist() != sorted(files):
                raise ValueError("Invalid Bot archive")
            archive.extractall(temp)
        test = Path(temp) / BASE / "scripts/lint-self-test.mjs"
        result = json.loads(subprocess.check_output(["node", str(test)], timeout=90))
        if result["status"] != "pass" or result["engine"] != version:
            raise ValueError(result)
        path.replace(target)
    digest = hashlib.sha256(target.read_bytes()).hexdigest()
    print(f"Baransu Bot {version} | {count} skills | manual lint OK | {target} | sha256 {digest}")
    receipt = DIST / "bot-verified.json"
    last = json.loads(read(receipt)) if receipt.exists() else {}
    if last.get("sha256") == digest:
        print(f"Bot 與本機上次讀回驗證的版本相同 {last['version']}（離線比對）")
    else:
        print("Bot 更新包尚未在本機核對雲端版本。發布 Plugin 時依 bot/README.md 同步私人 Bot。")


if __name__ == "__main__":
    main()
