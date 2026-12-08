import re
import sys
from pathlib import Path

from tree_sitter_language_pack import get_parser

TS_LANG = {
    ".ts": "typescript", ".mts": "typescript", ".cts": "typescript",
    ".tsx": "tsx",
    ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript",
    ".py": "python",
    ".sh": "bash", ".bash": "bash", ".zsh": "bash",
    ".css": "css",
    ".html": "html", ".htm": "html",
    ".toml": "toml",
    ".yml": "yaml", ".yaml": "yaml",
}
COMMENT_TYPES = {"comment", "line_comment", "block_comment", "hash_bang_line", "html_comment"}


def walk(node):
    stack = [node]
    while stack:
        n = stack.pop()
        yield n
        stack.extend(reversed(n.children))


def tree_comments(lang, src, base=0):
    tree = get_parser(lang).parse(src)
    spans = [(base + n.start_byte, base + n.end_byte) for n in walk(tree.root_node) if n.type in COMMENT_TYPES]
    if lang == "html":
        for n in walk(tree.root_node):
            if n.type in ("script_element", "style_element"):
                for c in n.children:
                    if c.type == "raw_text":
                        inner = "javascript" if n.type == "script_element" else "css"
                        spans += tree_comments(inner, c.text, base + c.start_byte)
    if lang == "python":
        spans += python_docstrings(tree.root_node)
    return spans


def python_docstrings(root):
    spans = []
    blocks = [root] + [b for n in walk(root) if n.type in ("function_definition", "class_definition") for b in [n.child_by_field_name("body")] if b is not None]
    for block in blocks:
        named = [c for c in block.named_children if c.type != "comment"]
        if not named:
            continue
        first = named[0]
        inner = first.named_children[0] if first.type == "expression_statement" and first.named_child_count == 1 else first
        if inner.type in ("string", "concatenated_string"):
            spans.append((first.start_byte, first.end_byte))
    return spans


def nested(text, line_open, block_open, block_close):
    spans = []
    i, n = 0, len(text)
    while i < n:
        if text[i] == '"':
            j = i + 1
            while j < n and text[j] != '"':
                j += 2 if text[j] == "\\" else 1
            i = j + 1
        elif text.startswith(line_open, i):
            j = text.find("\n", i)
            j = n if j == -1 else j
            spans.append((i, j))
            i = j
        elif text.startswith(block_open, i):
            depth, j = 1, i + len(block_open)
            while j < n and depth:
                if text.startswith(block_open, j):
                    depth += 1
                    j += len(block_open)
                elif text.startswith(block_close, j):
                    depth -= 1
                    j += len(block_close)
                else:
                    j += 1
            spans.append((i, j))
            i = j
        else:
            i += 1
    return spans


def tla_comments(text):
    head = re.search(r"^-{4,}\s*MODULE\b.*$", text, re.M)
    lo = head.start() if head else 0
    tails = list(re.finditer(r"^={4,}\s*$", text, re.M))
    hi = tails[-1].end() if tails else len(text)
    spans = [(0, lo)] if text[:lo].strip() else []
    spans += [(a + lo, b + lo) for a, b in nested(text[lo:hi], "\\*", "(*", "*)")]
    if text[hi:].strip():
        spans.append((hi, len(text)))
    return spans


def line_comments(text, pattern):
    spans, pos = [], 0
    for line in text.splitlines(keepends=True):
        if re.match(pattern, line):
            spans.append((pos, pos + len(line.rstrip("\r\n"))))
        pos += len(line)
    return spans


def comments(path: Path):
    text = path.read_bytes().decode("utf-8")
    if path.name == "Makefile":
        return text, tree_comments("make", text.encode("utf-8")), True
    if path.suffix in (".tla", ".cfg"):
        return text, tla_comments(text) if path.suffix == ".tla" else nested(text, "\\*", "(*", "*)"), False
    if path.suffix == ".lean":
        return text, nested(text, "--", "/-", "-/"), False
    if path.suffix in (".bat", ".cmd"):
        return text, line_comments(text, r"\s*(?:@?rem\b|::)"), False
    lang = TS_LANG.get(path.suffix)
    if lang is None:
        return text, [], False
    return text, tree_comments(lang, text.encode("utf-8")), True


def main():
    found = 0
    for name in sys.argv[1:]:
        path = Path(name)
        if not path.is_file():
            continue
        text, spans, in_bytes = comments(path)
        data = text.encode("utf-8") if in_bytes else text
        shebang = data.startswith(b"#!" if in_bytes else "#!")
        for a, b in sorted(spans):
            if a == 0 and shebang:
                continue
            line = data[:a].count(b"\n" if in_bytes else "\n") + 1
            snippet = data[a:b]
            snippet = (snippet.decode("utf-8", "replace") if in_bytes else snippet).strip().splitlines()[0][:100]
            print(f"{name}:{line}: {snippet}")
            found += 1
    sys.exit(1 if found else 0)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
