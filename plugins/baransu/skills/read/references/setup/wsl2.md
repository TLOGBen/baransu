# Setup — WSL2

## Prerequisites

- uv
- git
- gh CLI (optional; needed for private GitHub repo access)

## Self-Check Commands

Run these to verify the environment is ready:

```bash
uv --version
markitdown --version 2>&1 | grep -v onnxruntime | head -1
grep -qi microsoft /proc/version && echo "WSL2 detected" || echo "Not WSL2"
```

Expected: uv and markitdown versions printed, "WSL2 detected".

## markitdown Installation

```bash
uv tool install --managed-python --python 3.14 "markitdown[docx,pdf,pptx,xlsx,xls,outlook]"
```

## Chrome Setup

1. Install the "Claude in Chrome" extension in Windows Chrome.
2. WSL2 runs in NAT mode by default — Windows automatically forwards WSL2 ports. No extra `.wslconfig` changes are needed.
3. Test connectivity: run `mcp__claude-in-chrome__tabs_context_mcp`. If it returns tab data, Chrome is connected.

## Common Issues

### onnxruntime GPU warning

Symptom: markitdown prints a warning about onnxruntime GPU availability.

This is non-fatal. Suppress with:

```bash
markitdown "file.html" -o output.md 2>/dev/null
# or filter selectively:
markitdown "file.html" -o output.md 2>&1 | grep -v onnxruntime
```

### gh CLI not installed

For public GitHub repos, `gh` is not required — use `raw.githubusercontent.com` directly. For private repos, install gh and authenticate:

```bash
gh auth login
```
