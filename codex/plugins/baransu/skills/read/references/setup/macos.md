# Setup — macOS

## Prerequisites

- uv (`brew install uv`)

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

1. Install Google Chrome for macOS.
2. Install the "Claude in Chrome" extension.
3. Test connectivity: run `mcp__claude-in-chrome__tabs_context_mcp`.

## Clipboard

`pbpaste` is built-in on macOS. No extra installation is needed.

```bash
pbpaste  # prints clipboard contents to stdout
```

## Common Issues

### Apple Silicon (M1/M2/M3)

markitdown installs ARM-native wheels on Apple Silicon. This is expected and works correctly — no special flags needed.
