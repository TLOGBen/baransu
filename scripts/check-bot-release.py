"""Public build summary and offline version gate for the private publisher."""
import hashlib
import json
import os
import re
import runpy
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = "codex/plugins/baransu/.codex-plugin/plugin.json"
BASE = "skills/baransu-bot/"
STABLE = re.compile(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}")


def decision(source, installed):
    if not STABLE.fullmatch(source):
        return "non-release"
    if not installed:
        return "not-checked"
    if not STABLE.fullmatch(installed):
        raise ValueError("Invalid installed release")
    target, current = (tuple(map(int, v.split("."))) for v in (source, installed))
    return "behind" if target > current else "same" if target == current else "ahead"


def inspect_package(path, version):
    with zipfile.ZipFile(path) as archive:
        names = archive.namelist()
        if len(set(names)) != len(names) or archive.testzip():
            raise ValueError("Invalid archive")
        manifest = json.loads(archive.read("plugin.json"))
        if manifest["name"] != "baransu-bot" or manifest["version"] != version:
            raise ValueError("Unexpected package identity or version")
        expected, source_version, _ = runpy.run_path(str(ROOT / "scripts/build-bot.py"))["package"]()
        if source_version != version or set(names) != expected.keys():
            raise ValueError("Package inventory differs from source")
        for name, content in expected.items():
            if archive.read(name) != content.encode("utf-8"):
                raise ValueError(f"Package content differs from source: {name}")
        entry = archive.read(BASE + "SKILL.md").decode()
        guides = sorted(n for n in names if n.endswith("/guide.md") and n.count("/") == 4)
        indexed = re.findall(r"^- /([a-z0-9-]+) — ", entry, re.M)
        if sorted(indexed) != sorted(n.split("/")[-2] for n in guides):
            raise ValueError("Guide inventory differs from entry")
        if not guides or f"## Baransu {version}\n" not in entry:
            raise ValueError("Missing versioned entry or guides")
        for name in guides:
            if not archive.read(name).strip() or f"- /{name.split('/')[-2]} — " not in entry:
                raise ValueError("Guide missing from entry")
    return {"source_version": version, "archive_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "guides": guides}


def main():
    version = json.loads((ROOT / MANIFEST).read_text(encoding="utf-8"))["version"]
    dist = ROOT / "dist"
    summary = inspect_package(dist / "baransu-bot.zip", version)
    state = decision(version, os.environ.get("PRIVATE_BOT_VERSION"))
    summary.update(commit=os.getenv("GITHUB_SHA"), event=os.getenv("GITHUB_EVENT_NAME"),
                   ref=os.getenv("GITHUB_REF"), private_bot_check=state)
    (dist / "bot-release-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
    report = (f"Baransu Bot {version} | {len(summary['guides'])} guides | "
              f"private_bot_check={state} | sha256 {summary['archive_sha256']}")
    print(report)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as output:
            print(report, "\n\nBuild only. Private publication and runtime checks run separately.", file=output)


if __name__ == "__main__":
    main()
