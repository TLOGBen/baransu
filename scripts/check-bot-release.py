#!/usr/bin/env python3
"""Create a public, non-sensitive summary for the Baransu Bot release check."""
from __future__ import annotations
import hashlib, json, os, re, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
PLUGIN_MANIFEST = ROOT / "codex/plugins/baransu/.codex-plugin/plugin.json"
BOT_ARCHIVE = ROOT / "dist/baransu-bot.zip"
SUMMARY = ROOT / "dist/bot-release-summary.json"
SEMVER = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$")
def version_tuple(value: str) -> tuple[int, int, int]:
    match = SEMVER.fullmatch(value)
    if not match:
        raise ValueError(f"not a strict semantic version: {value!r}")
    return tuple(int(part) for part in match.groups())
def main() -> int:
    manifest = json.loads(PLUGIN_MANIFEST.read_text(encoding="utf-8"))
    source_version = str(manifest["version"])
    version_tuple(source_version)
    if not BOT_ARCHIVE.is_file():
        raise SystemExit("dist/baransu-bot.zip is missing; run make ship-check first")
    digest = hashlib.sha256(BOT_ARCHIVE.read_bytes()).hexdigest()
    private_version = os.environ.get("PRIVATE_BOT_VERSION", "").strip()
    private_state = "not-checked"
    detail = ("Private Bot was not inspected by public CI. Run this workflow manually "
              "with the currently observed private Bot version before publishing.")
    if private_version:
        version_tuple(private_version)
        if version_tuple(source_version) > version_tuple(private_version):
            private_state, detail = "behind", "The private Bot version is older than the source release."
        elif version_tuple(source_version) == version_tuple(private_version):
            private_state, detail = "same", "The private Bot version matches the source release; do not republish."
        else:
            private_state, detail = "ahead", "The private Bot version is newer than this source release; investigate before publishing."
    summary = {"source_version": source_version, "archive": "dist/baransu-bot.zip",
               "archive_sha256": digest, "private_bot_check": private_state, "detail": detail}
    SUMMARY.parent.mkdir(exist_ok=True)
    SUMMARY.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"source_version={source_version}")
    print(f"archive_sha256={digest}")
    print(f"private_bot_check={private_state}")
    print(detail)
    step_summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if step_summary:
        with open(step_summary, "a", encoding="utf-8") as out:
            out.write("## Baransu Bot release check\n\n")
            out.write(f"- Source version: `{source_version}`\n")
            out.write(f"- Archive SHA-256: `{digest}`\n")
            out.write(f"- Private Bot check: **{private_state}**\n")
            out.write(f"- {detail}\n")
            if private_state == "behind":
                out.write("\n**Action required:** inspect the verified package and update the same USER/PRIVATE Bot through Plugin Creator.\n")
    return 0
if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, KeyError, json.JSONDecodeError, ValueError) as exc:
        print(f"release check failed: {exc}", file=sys.stderr)
        raise SystemExit(1)
