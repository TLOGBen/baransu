#!/usr/bin/env python3
from __future__ import annotations

from css_property_scan import escaped_property_findings

import argparse
import html
import math
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from html_comments import TokenizerComments

ROOT = Path(__file__).resolve().parent.parent.parent.parent
ASSET_DIR = ROOT / "assets/diagram"

CSS_MOVES_MARK_RE = re.compile(
    r"(?:^|[{;}\n])\s*(?:-(?:webkit|moz|ms|o)-)?"
    r"(?P<prop>transform|translate|rotate|scale"
    r"|cx|cy|r|x|y"
    r"|offset(?:-(?:path|distance|position|anchor|rotate))?)"
    r"\s*:",
    re.IGNORECASE,
)
NUMBER_RE = re.compile(
    r"[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?"
)
DIGIT_RE = re.compile(r"\d")
DECLARES_BUBBLE_RE = re.compile(r"\bdata-size\s*=", re.IGNORECASE)
HTML_COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)

ACCENT_RE = re.compile(
    r"#bf4520\b|#f08a59\b|rgba\(\s*191\s*,\s*69\s*,\s*32\b|rgba\(\s*240\s*,\s*138\s*,\s*89\b",
    re.IGNORECASE,
)

RESIDUAL_TOLERANCE = 1.0
RADIUS_TOLERANCE = 1.0
VALUE_TOLERANCE = 0.001
TICK_TOLERANCE = 6.0
LABEL_TOLERANCE = 0.5
OVERLAP_SLACK = 0.5

GROUP_TAGS = ("g", "svg")
BODY_TAGS = ("text", "title", "desc", "style")
MARK_TAGS = ("circle",)

CSS_STRING_RE = re.compile(
    r"""/\*.*?(?:\*/|\Z)|(?<![-#@\w\x00\x80-\U0010ffff])url\((?![ \t\n\r\f]*["'])(?:\\[\s\S]|[^)\\])*\)|\\[\s\S]"""
    r"""|(?P<string>"(?:\\[\s\S]|[^"\\\n\r\f])*"|'(?:\\[\s\S]|[^'\\\n\r\f])*')"""
    r"""|(?P<bad>"(?:\\[\s\S]|[^"\\\n\r\f])*|'(?:\\[\s\S]|[^'\\\n\r\f])*)""",
    re.DOTALL | re.IGNORECASE,
)

def blank_css_strings(css: str) -> str:
    masked = CSS_STRING_RE.sub(lambda found: " " * len(found.group()), css)

    def blank(found):
        text = found.group()
        if text[0] in "/\\":
            return text
        if found.group("bad") is not None:
            return text.replace("/*", "  ").replace("*/", "  ")
        if text[0] not in "\"'":
            return text[:4] + re.sub(r"[^\w\n-]", "_", text[4:-1]) + ")"
        after = re.compile(r"[{;}]").search(masked, found.end())
        start = max(masked.rfind(mark, 0, found.start()) for mark in "{;}") + 1
        if (after and after.group() == "{") or masked[start:found.start()].lstrip().startswith("@"):
            return text
        return re.sub(r"[^\n]", " ", text)

    blanked = CSS_STRING_RE.sub(blank, css)
    if "\\" in blanked or html.unescape(css) != css:
        return css.replace("/*", "  ").replace("*/", "  ")
    return blanked

def blank_comments_outside_strings(css: str) -> str:
    return CSS_STRING_RE.sub(
        lambda found: re.sub(r"[^\n]", " ", found.group()) if found.group().startswith("/*") else found.group(),
        css,
    )

class Element:

    __slots__ = ("tag", "attrs", "offset", "line", "body", "ancestor")

    def __init__(self, tag, attrs, offset, line, ancestor):
        self.tag = tag
        self.attrs = attrs
        self.offset = offset
        self.line = line
        self.body = ""
        self.ancestor = ancestor

class Bubble:
    __slots__ = ("name", "x", "y", "size", "cx", "cy", "r", "accent", "line")

    def __init__(self, name, x, y, size, cx, cy, r, accent, line):
        self.name = name
        self.x, self.y, self.size = x, y, size
        self.cx, self.cy, self.r = cx, cy, r
        self.accent = accent
        self.line = line

def first_wins(attrs) -> dict:
    seen = {}
    for name, value in attrs:
        seen.setdefault(name, "" if value is None else value)
    return seen

class _Scanner(TokenizerComments, HTMLParser):
    def __init__(self, source: str):
        super().__init__(convert_charrefs=True)
        self.circles: list = []
        self.texts: list = []
        self.named: list = []
        self.styles: list = []
        self.error = None
        self._groups: list = []
        self._open: list = []
        self._line_starts = [0]
        for index, char in enumerate(source):
            if char == "\n":
                self._line_starts.append(index + 1)
        try:
            self.feed(source)
            self.close()
        except Exception as exc:
            self.error = "%s: %s" % (type(exc).__name__, exc)

    def _offset(self) -> int:
        line, column = self.getpos()
        return self._line_starts[line - 1] + column

    def _ancestor(self):
        for _tag, how in reversed(self._groups):
            if how is not None:
                return how
        return None

    def handle_starttag(self, tag, attrs):
        self._start(tag, first_wins(attrs), closes=False)

    def handle_startendtag(self, tag, attrs):
        self._start(tag, first_wins(attrs), closes=True)

    def _start(self, tag, attrs, closes):
        if tag in GROUP_TAGS:
            if not closes:
                how = None
                if "transform" in attrs:
                    how = "an ancestor <g>/<svg> transform"
                elif transform_carrier(attrs) is not None:
                    how = "an ancestor <g>/<svg> style transform"
                self._groups.append((tag, how))
            return
        if tag not in MARK_TAGS and tag not in BODY_TAGS:
            return
        element = Element(tag, attrs, self._offset(), self.getpos()[0], self._ancestor())
        if tag == "circle":
            self.circles.append(element)
            return
        if tag == "text":
            self.texts.append(element)
        elif tag == "style":
            self.styles.append(element)
        else:
            self.named.append(element)
        if not closes:
            self._open.append((tag, element))

    def handle_endtag(self, tag):
        stack = self._groups if tag in GROUP_TAGS else self._open if tag in BODY_TAGS else None
        if stack is None:
            return
        for index in range(len(stack) - 1, -1, -1):
            if stack[index][0] == tag:
                del stack[index:]
                return

    def handle_data(self, data):
        if self._open:
            self._open[-1][1].body += data

def parse_document(source: str) -> _Scanner:
    return _Scanner(source)

def attrs_of(raw: str) -> dict:

    class _One(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.attrs = {}

        def handle_starttag(self, tag, attrs):
            self.attrs = first_wins(attrs)

        handle_startendtag = handle_starttag

    scanner = _One()
    scanner.feed("<x " + raw + ">")
    scanner.close()
    return scanner.attrs

def transform_carrier(attrs: dict):
    if "transform" in attrs:
        return "transform=%r" % attrs["transform"]
    style = attrs.get("style")
    if style is not None:
        found = css_moves_mark(style)
        if found is not None:
            return "style=%r (the %s property)" % (style, found.group("prop").lower())
    return None

def css_moves_mark(css: str):
    stripped = blank_comments_outside_strings(blank_css_strings(css))
    return CSS_MOVES_MARK_RE.search(stripped)

def declares_bubble(source: str) -> bool:
    return DECLARES_BUBBLE_RE.search(HTML_COMMENT_RE.sub("", source)) is not None

def plain(body: str) -> str:
    return body.strip()

def number(value):
    if value is None:
        return None
    try:
        parsed = float(str(value).replace(",", ""))
    except (TypeError, ValueError):
        return None
    return parsed if math.isfinite(parsed) else None

def printed_number(body: str):
    match = NUMBER_RE.search(body)
    if match is None:
        return None, "prints no number"
    outside = body[:match.start()] + body[match.end():]
    if DIGIT_RE.search(outside):
        return None, "prints more than one numeric token"
    value = number(match.group())
    if value is None:
        return None, "prints a number this checker cannot read"
    return value, None

def median(values: list) -> float:
    ordered = sorted(values)
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2.0

def fit(points: list) -> tuple:
    slopes = [
        (cb - ca) / (vb - va)
        for index, (va, ca) in enumerate(points)
        for vb, cb in points[index + 1:]
        if vb != va
    ]
    if not slopes:
        return None, None
    slope = median(slopes)
    return slope, median([c - slope * v for v, c in points])

def outliers(points: list, tolerance: float) -> list:
    if len(points) < 4:
        return []
    found = []
    for index, (value, drawn) in enumerate(points):
        peers = points[:index] + points[index + 1:]
        slope, intercept = fit(peers)
        if slope is None:
            continue
        expected = slope * value + intercept
        if abs(drawn - expected) > tolerance:
            found.append((index, drawn, expected))
    return found

def named_text(doc: _Scanner) -> str:
    return " ".join(plain(element.body) for element in doc.named).casefold()

def looks_like_bubble(path: Path, source: str) -> bool:
    if path.name.startswith("example-bubble"):
        return True
    if declares_bubble(source):
        return True
    described = named_text(parse_document(source))
    return "bubble chart" in described or "bubble plot" in described

def parse_bubbles(doc: _Scanner, findings: list, name: str) -> list:
    bubbles = []
    for element in doc.circles:
        attrs = element.attrs
        line = element.line
        if "data-size" not in attrs:
            continue
        label = attrs.get("data-name")
        if label is None:
            findings.append(
                "%s:%d: a bubble declares data-size but no data-name — an unnamed "
                "bubble cannot be labelled or cross-checked"
                % (name, line)
            )
            continue
        missing = [key for key in ("data-x", "data-y", "cx", "cy", "r")
                   if key not in attrs]
        if missing:
            findings.append(
                "%s:%d: bubble %r is missing %s — a bubble must declare all three "
                "values and all three drawn quantities or it cannot be verified"
                % (name, line, label, ", ".join(missing))
            )
            continue
        parsed = [number(attrs[key])
                  for key in ("data-x", "data-y", "data-size", "cx", "cy", "r")]
        if any(value is None for value in parsed):
            findings.append(
                "%s:%d: bubble %r has a value or coordinate that is not a finite "
                "number — cannot verify its position or area"
                % (name, line, label)
            )
            continue
        if parsed[2] <= 0:
            findings.append(
                "%s:%d: bubble %r declares data-size=%g — area cannot encode a "
                "non-positive value. Omit the item and note the omission in the "
                "source line" % (name, line, label, parsed[2])
            )
            continue
        if parsed[5] <= 0:
            findings.append(
                "%s:%d: bubble %r has r=%g — a bubble with no area states no value"
                % (name, line, label, parsed[5])
            )
            continue
        accent = bool(ACCENT_RE.search(attrs.get("stroke", "")))
        bubbles.append(Bubble(label, parsed[0], parsed[1], parsed[2], parsed[3],
                              parsed[4], parsed[5], accent, line))
    return bubbles

def check_transforms(doc: _Scanner, findings: list, name: str) -> None:

    def report(element, what, how):
        findings.append(
            "%s:%d: %s carries %s — this checker validates raw cx/cy/r and x/y "
            "attributes, so a transform moves the rendered mark away from the "
            "number it was checked against. Bake the offset into the coordinates "
            "instead" % (name, element.line, what, how)
        )

    def check_element(element, what):
        how = transform_carrier(element.attrs)
        if how is None:
            how = element.ancestor
        if how is not None:
            report(element, what, how)

    for element in doc.circles:
        if "data-size" in element.attrs:
            check_element(element, "bubble %r" % element.attrs.get("data-name", "?"))

    for element in doc.texts:
        if "data-name" in element.attrs or "data-tick" in element.attrs:
            check_element(element, "a bound label (%s)" % plain(element.body)[:20])

    for element in doc.styles:
        found = css_moves_mark(element.body)
        if found:
            findings.append(
                "%s:%d: a CSS `%s` declaration — this checker cannot tell "
                "which marks it applies to, and a transform on verified geometry "
                "invalidates every coordinate here. Remove it, or bake the offset "
                "into the coordinates"
                % (name, element.line + element.body.count("\n", 0, found.start("prop")),
                   found.group("prop").lower())
            )

def check_axis(bubbles: list, axis: str, findings: list, name: str):
    if axis == "x":
        points = [(b.x, b.cx) for b in bubbles]
        drawn_attr = "cx"
    else:
        points = [(b.y, b.cy) for b in bubbles]
        drawn_attr = "cy"
    line = bubbles[0].line

    slope, intercept = fit(points)
    if slope is None:
        findings.append(
            "%s:%d: the %s axis has no two distinct declared values, so its scale "
            "cannot be derived and no position on it is verifiable"
            % (name, line, axis)
        )
        return None, None

    if slope == 0 or not all(map(math.isfinite, (slope, intercept))):
        findings.append(
            "%s:%d: the %s axis has a zero or non-finite scale — distinct "
            "values must map to distinct finite positions" % (name, line, axis)
        )
        return None, None

    for index, (value, _drawn) in enumerate(points):
        peer_values = {points[i][0] for i in range(len(points)) if i != index}
        if len(peer_values) < 2:
            b = bubbles[index]
            findings.append(
                "%s:%d: bubble %r holds the only distinct %s value (%g) — its "
                "peers cannot describe a scale to check it against, so its "
                "position would define the axis instead of being verified by "
                "it. An axis needs two distinct values among the other bubbles"
                % (name, b.line, b.name, axis, value)
            )

    for index, drawn, expected in outliers(points, RESIDUAL_TOLERANCE):
        b = bubbles[index]
        findings.append(
            "%s:%d: bubble %r declares %s=%g but draws %s=%g where the shared %s "
            "scale its peers describe puts it at %.1f — off by %.1f px. Crowded "
            "bubbles are data; never nudge one aside"
            % (name, b.line, b.name, axis,
               points[index][0], drawn_attr, drawn, axis, expected,
               abs(drawn - expected))
        )
    return slope, intercept

def check_area(bubbles: list, findings: list, name: str) -> None:
    if len(bubbles) < 4:
        return
    ratios = [b.r * b.r / b.size for b in bubbles]
    for index, b in enumerate(bubbles):
        peers = ratios[:index] + ratios[index + 1:]
        expected = math.sqrt(median(peers) * b.size)
        if abs(b.r - expected) > RADIUS_TOLERANCE:
            findings.append(
                "%s:%d: bubble %r declares size %g but draws r=%g where the area "
                "scale its peers share puts %.1f — area must be proportional to "
                "the value (r = K*sqrt(size)), and radius-proportional sizing "
                "shows a 6x value as 36x the ink"
                % (name, b.line, b.name, b.size, b.r, expected)
            )

def check_focal(bubbles: list, findings: list, name: str) -> None:
    accented = [b for b in bubbles if b.accent]
    for extra in accented[1:]:
        findings.append(
            "%s:%d: bubble %r also carries the accent stroke — one accent bubble "
            "max (%r already has it). A second focal mark is a second editorial "
            "claim, and the ink ramp exists so everything else stays ranked "
            "without spending the accent"
            % (name, extra.line, extra.name, accented[0].name)
        )

def check_paint_order(bubbles: list, findings: list, name: str) -> None:
    for index, a in enumerate(bubbles):
        for b in bubbles[index + 1:]:
            gap = math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.r + b.r)
            if gap < -OVERLAP_SLACK and a.r < b.r:
                findings.append(
                    "%s:%d: bubble %r (r=%g) overlaps %r (r=%g) but is painted "
                    "first — draw overlapping bubbles largest-first so the small "
                    "one stays on top and both areas stay readable"
                    % (name, a.line, a.name, a.r, b.name, b.r)
                )

def check_labels(bubbles: list, doc: _Scanner, findings: list, name: str) -> None:
    centres = {b.name: (b.cx, b.cy) for b in bubbles}
    seen = set()
    for element in doc.texts:
        attrs = element.attrs
        label = attrs.get("data-name")
        if label is None:
            continue
        line = element.line
        body = plain(element.body)
        if label not in centres:
            findings.append(
                "%s:%d: a label names bubble %r, which no circle declares — a "
                "label with no mark is not verifiable and reads as data"
                % (name, line, label)
            )
            continue
        if label in seen:
            findings.append(
                "%s:%d: a second label for bubble %r — one bubble, one label, or "
                "the figure states two things about one mark"
                % (name, line, label)
            )
            continue
        seen.add(label)
        if body.casefold() != label.casefold():
            findings.append(
                "%s:%d: a label bound to bubble %r reads %r — the visible text "
                "and the binding must agree"
                % (name, line, label, body[:28])
            )
            continue
        x, y = number(attrs.get("x")), number(attrs.get("y"))
        if x is None or y is None:
            findings.append(
                "%s:%d: the label for bubble %r has no readable x/y, so its "
                "placement cannot be checked"
                % (name, line, label)
            )
            continue
        own_cx, own_cy = centres[label]
        own = math.hypot(x - own_cx, y - own_cy)
        nearest = min(
            (other for other in centres if other != label),
            key=lambda other: math.hypot(x - centres[other][0],
                                         y - centres[other][1]),
            default=None,
        )
        if nearest is not None:
            near = math.hypot(x - centres[nearest][0], y - centres[nearest][1])
            if near < own - LABEL_TOLERANCE:
                findings.append(
                    "%s:%d: the label for bubble %r is drawn at (%g, %g), nearer "
                    "%r's centre than its own — a label on the wrong bubble "
                    "renames the mark"
                    % (name, line, label, x, y, nearest)
                )

def check_ticks(x_fit, y_fit, doc: _Scanner, findings: list, name: str) -> None:
    ticks = {"x": [], "y": []}
    for element in doc.texts:
        attrs = element.attrs
        axis = attrs.get("data-tick")
        if axis is None:
            continue
        line = element.line
        if axis not in ("x", "y"):
            findings.append(
                "%s:%d: a tick label has data-tick=%r, which is neither 'x' nor "
                "'y'" % (name, line, axis)
            )
            continue
        declared = number(attrs.get("data-value"))
        if declared is None:
            findings.append(
                "%s:%d: a %s tick has no readable data-value — an unbound axis "
                "number is the cheapest way to relabel a whole chart"
                % (name, line, axis)
            )
            continue
        body = plain(element.body)
        shown, reason = printed_number(body)
        if shown is None:
            findings.append(
                "%s:%d: the %s tick for %g %s (%r) — print one complete number "
                "per tick" % (name, line, axis, declared, reason, body[:28])
            )
            continue
        if abs(shown - declared) > VALUE_TOLERANCE:
            findings.append(
                "%s:%d: a %s tick prints %r but declares %g — the label and the "
                "binding must state one number"
                % (name, line, axis, body[:28], declared)
            )
            continue
        position = number(attrs.get("x" if axis == "x" else "y"))
        if position is None:
            findings.append(
                "%s:%d: the %s tick for %g has no readable position"
                % (name, line, axis, declared)
            )
            continue
        ticks[axis].append((declared, position, line))

    for axis, fit_pair in (("x", x_fit), ("y", y_fit)):
        entries = ticks[axis]
        if len({value for value, _pos, _line in entries}) < 2:
            findings.append(
                "%s: the %s axis binds %d distinct tick value(s) — an axis needs "
                "at least two bound ticks (data-tick/data-value) or its printed "
                "scale is unverifiable against the drawn one"
                % (name, axis, len({v for v, _p, _l in entries}))
            )
            continue
        slope, intercept = fit_pair
        if slope is None:
            continue
        for value, position, line in entries:
            expected = slope * value + intercept
            if abs(position - expected) > TICK_TOLERANCE:
                findings.append(
                    "%s:%d: the %s tick for %g is drawn at %g but the scale the "
                    "bubbles themselves describe puts that value at %.1f — the "
                    "printed axis and the drawn positions disagree, so every "
                    "reading off this axis is wrong"
                    % (name, line, axis, value, position, expected)
                )

def check_source(path: Path, raw: str) -> list:
    escaped = escaped_property_findings(raw)
    if escaped:
        return [f"{path.name}: {finding}" for finding in escaped]
    """Findings for one already-read document."""
    findings: list = []
    doc = parse_document(raw)
    if doc.error is not None:
        findings.append(
            "%s: presents as a bubble chart but could not be parsed as HTML (%s) — "
            "refusing to report OK on a file this checker could not read"
            % (path.name, doc.error)
        )
        return findings
    if declares_bubble(raw) and not any("data-size" in e.attrs for e in doc.circles):
        findings.append(
            "%s: declares data-size but no complete <circle> could be parsed — an "
            "unclosed attribute quote swallows the tag; fix the markup. Refusing "
            "to report OK on a file this checker could not read" % path.name
        )
        return findings
    bubbles = parse_bubbles(doc, findings, path.name)

    if len(bubbles) < 4:
        findings.append(
            "%s: presents as a bubble chart but declares %d verifiable bubble(s) "
            "— each needs data-name, data-x, data-y, data-size, cx, cy and r, "
            "and the leave-one-out scale test needs four. Refusing to report OK "
            "on a file this checker could not read" % (path.name, len(bubbles))
        )
        return findings

    check_transforms(doc, findings, path.name)
    x_fit = check_axis(bubbles, "x", findings, path.name)
    y_fit = check_axis(bubbles, "y", findings, path.name)
    check_area(bubbles, findings, path.name)
    check_focal(bubbles, findings, path.name)
    check_paint_order(bubbles, findings, path.name)
    check_labels(bubbles, doc, findings, path.name)
    check_ticks(x_fit, y_fit, doc, findings, path.name)
    return findings

def check(path: Path) -> list:
    raw = path.read_text(encoding="utf-8")
    if not looks_like_bubble(path, raw):
        return []
    return check_source(path, raw)

def targets(args: argparse.Namespace) -> list:
    if args.all:
        return sorted(ASSET_DIR.glob("example-*.html"))
    return [Path(p) for p in args.paths]

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify bubble positions and areas against the values they declare."
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument(
        "--all", action="store_true",
        help="check every shipped example that presents as a bubble chart",
    )
    args = parser.parse_args()
    if not args.all and not args.paths:
        parser.print_help()
        return 2

    findings: list = []
    checked = 0
    skipped = 0
    for path in targets(args):
        if not path.is_file():
            print("error: %s is not a readable file" % path, file=sys.stderr)
            return 2
        try:
            raw = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            print("error: cannot read %s: %s" % (path, error), file=sys.stderr)
            return 2
        if not looks_like_bubble(path, raw):
            skipped += 1
            continue
        findings.extend(check_source(path, raw))
        checked += 1

    for finding in findings:
        print(finding)
    tail = " (%d file(s) skipped as out of scope)" % skipped if skipped else ""
    if findings:
        print("\n%d bubble finding(s) across %d file(s).%s"
              % (len(findings), checked, tail))
        return 1
    if not checked:
        print("OK bubble: no bubble chart found to check%s" % tail)
        return 0
    print("OK bubble: %d file(s), shared x and y scales, area proportional to every "
          "declared size, at most one accent bubble, largest-first paint order, and "
          "every bound label and tick agreeing with the mark it describes%s"
          % (checked, tail))
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
