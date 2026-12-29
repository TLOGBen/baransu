# Setup — Linux

## Prerequisites

- uv
- git

## Self-Check Commands

```bash
uv --version
markitdown --version
```

Expected: uv and markitdown versions printed.

## markitdown Installation

```bash
uv tool install --managed-python --python 3.14 "markitdown[docx,pdf,pptx,xlsx,xls,outlook]"
```

## Chrome Setup

1. Install Google Chrome for Linux.
2. Install the "Claude in Chrome" extension.
3. The extension connects via a local port. Test: run `mcp__claude-in-chrome__tabs_context_mcp`.

## Clipboard Support

Install `xclip` for clipboard access:

```bash
sudo apt install xclip
# or for xsel:
sudo apt install xsel
```

The skill tries `xclip` first, then `xsel` as fallback.
