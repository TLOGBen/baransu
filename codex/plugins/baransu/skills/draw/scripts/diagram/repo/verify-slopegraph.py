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
    r"|x1|y1|x2|y2|x|y"
    r"|offset(?:-(?:path|distance|position|anchor|rotate))?)"
    r"\s*:",
    re.IGNORECASE,
)
DECLARES_SERIES_RE = re.compile(r"<line\b[^>]*\bdata-series\s*=", re.IGNORECASE)
HTML_COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)
NUMBER_RE = re.compile(
    r"[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?"
)
DIGIT_RE = re.compile(r"\d")

RESIDUAL_TOLERANCE = 1.0
ORIGIN_TOLERANCE = 0.5
SCALE_TOLERANCE = 1.0
VALUE_TOLERANCE = 0.001
CAPTION_TOLERANCE = 0.5
ROW_TOLERANCE = 0.5

GROUP_TAGS = ("g", "svg")
BODY_TAGS = ("text", "title", "desc", "style")
MARK_TAGS = ("line",)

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

class Series:
    __slots__ = ("name", "frm", "to", "x1", "y1", "x2", "y2", "line")

    def __init__(self, name, frm, to, x1, y1, x2, y2, line):
        self.name = name
        self.frm, self.to = frm, to
        self.x1, self.y1 = x1, y1
        self.x2, self.y2 = x2, y2
        self.line = line

    def value(self, end):
        return self.frm if end == "from" else self.to

    def endpoint_y(self, end):
        return self.y1 if end == "from" else self.y2

    def axis_x(self, end):
        return self.x1 if end == "from" else self.x2

def first_wins(attrs) -> dict:
    seen = {}
    for name, value in attrs:
        seen.setdefault(name, "" if value is None else value)
    return seen

class _Scanner(TokenizerComments, HTMLParser):
    def __init__(self, source: str):
        super().__init__(convert_charrefs=True)
        self.lines: list = []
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
        if tag == "line":
            self.lines.append(element)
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

def declares_series(source: str) -> bool:
    return DECLARES_SERIES_RE.search(HTML_COMMENT_RE.sub("", source)) is not None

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
        (yb - ya) / (vb - va)
        for index, (va, ya) in enumerate(points)
        for vb, yb in points[index + 1:]
        if vb != va
    ]
    if not slopes:
        return None, None
    slope = median(slopes)
    return slope, median([y - slope * v for v, y in points])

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

def looks_like_slopegraph(path: Path, source: str) -> bool:
    if path.name.startswith("example-slopegraph"):
        return True
    if declares_series(source):
        return True
    doc = parse_document(source)
    if any("data-series" in element.attrs for element in doc.lines):
        return True
    described = named_text(doc)
    return "slopegraph" in described or "slope graph" in described

def parse_series(doc: _Scanner, findings: list, name: str) -> list:
    series = []
    for element in doc.lines:
        attrs = element.attrs
        label = attrs.get("data-series")
        if label is None:
            continue
        line = element.line
        missing = [key for key in ("data-from", "data-to", "x1", "y1", "x2", "y2")
                   if key not in attrs]
        if missing:
            findings.append(
                "%s:%d: series %r declares data-series but is missing %s — a series "
                "line must state both values and both endpoints or it cannot be verified"
                % (name, line, label, ", ".join(missing))
            )
            continue
        parsed = [number(attrs[key])
                  for key in ("data-from", "data-to", "x1", "y1", "x2", "y2")]
        if any(value is None for value in parsed):
            findings.append(
                "%s:%d: series %r has a value or coordinate that is not a finite "
                "number — cannot verify its slope"
                % (name, line, label)
            )
            continue
        series.append(Series(label, parsed[0], parsed[1], parsed[2], parsed[3],
                             parsed[4], parsed[5], line))
    return series

def check_transforms(doc: _Scanner, findings: list, name: str) -> None:

    def report(element, what, how):
        findings.append(
            "%s:%d: %s carries %s — this checker validates raw x/y attributes, so "
            "a transform moves the rendered mark away from the number it was "
            "checked against. Bake the offset into the coordinates instead"
            % (name, element.line, what, how)
        )

    def check_element(element, what):
        how = transform_carrier(element.attrs)
        if how is None:
            how = element.ancestor
        if how is not None:
            report(element, what, how)

    for element in doc.lines:
        if "data-series" in element.attrs:
            check_element(element, "series %r" % element.attrs["data-series"])

    for element in doc.texts:
        if "data-series" in element.attrs or "data-axis" in element.attrs:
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

def check_axes(series: list, findings: list, name: str) -> None:
    for attr, end in (("x1", "from"), ("x2", "to")):
        positions = sorted({round(s.axis_x(end), 3) for s in series})
        if len(positions) > 1:
            offenders = ", ".join("%s at %g" % (s.name, s.axis_x(end)) for s in series)
            findings.append(
                "%s:%d: series do not share one %s — found %s (%s). Every line must "
                "run between the same two axes or the slopes are not comparable"
                % (name, series[0].line, attr,
                   "/".join("%g" % p for p in positions), offenders)
            )

def check_scale(series: list, findings: list, name: str) -> None:
    left = [(s.frm, s.y1) for s in series]
    right = [(s.to, s.y2) for s in series]
    combined = left + right
    values = [v for v, _ in combined]
    span = max(values) - min(values)
    mid = (max(values) + min(values)) / 2.0
    line = series[0].line

    left_fit = fit(left)
    right_fit = fit(right)

    if any(slope is not None and
           (slope == 0 or not all(map(math.isfinite, (slope, intercept))))
           for slope, intercept in (left_fit, right_fit)):
        findings.append(
            "%s:%d: a value axis has a zero or non-finite scale — distinct "
            "values must map to distinct finite positions" % (name, line)
        )
        return

    if left_fit[0] is not None and right_fit[0] is not None:
        slope_drift = abs(left_fit[0] - right_fit[0]) * span
        if slope_drift > SCALE_TOLERANCE:
            findings.append(
                "%s:%d: the two axes are not on the same scale — %.4g px/unit on the "
                "left against %.4g on the right, which puts the same value up to "
                "%.1f px apart across the plotted range. Both axes must use one scale "
                "or every slope is a lie"
                % (name, line, left_fit[0], right_fit[0], slope_drift)
            )
            return
        origin_drift = abs((left_fit[0] * mid + left_fit[1])
                           - (right_fit[0] * mid + right_fit[1]))
        if origin_drift > ORIGIN_TOLERANCE:
            findings.append(
                "%s:%d: the two axes share a scale but not an origin — offset by "
                "%.1f px at mid-domain. A shifted axis tilts every slope by the same "
                "amount, so the comparison between series survives and every rate is "
                "wrong" % (name, line, origin_drift)
            )
            return
    elif left_fit[0] is None and right_fit[0] is None:
        findings.append(
            "%s:%d: neither axis has two distinct values, so the scale cannot be "
            "derived and no slope here is verifiable" % (name, line)
        )
        return

    ends = ["from"] * len(left) + ["to"] * len(right)
    for index, drawn, expected in outliers(combined, RESIDUAL_TOLERANCE):
        s = series[index % len(series)]
        value = combined[index][0]
        findings.append(
            "%s:%d: series %r draws its %s endpoint (%g) at y=%g where the shared "
            "scale its peers describe puts %g at y=%.1f — off by %.1f px. Do not move "
            "a point to make room for its label"
            % (name, s.line, s.name, ends[index], value, drawn,
               value, expected, abs(drawn - expected))
        )

def misplaced_row(series: list, owner: str, end: str, y: float):
    own = min(abs(y - s.endpoint_y(end)) for s in series if s.name == owner)
    for other in series:
        if other.name != owner and abs(y - other.endpoint_y(end)) < own - ROW_TOLERANCE:
            return other.name
    return None

def collect_bound_labels(doc: _Scanner, findings: list, name: str) -> dict:
    found = {}
    for element in doc.texts:
        attrs = element.attrs
        label, end = attrs.get("data-series"), attrs.get("data-end")
        if label is None or end is None:
            continue
        role = attrs.get("data-role", "value")
        key = (label, end, role)
        if key in found:
            findings.append(
                "%s:%d: a second %s %s label for series %r — one endpoint, one "
                "label, or the figure states two things about one point"
                % (name, element.line, end, role, label)
            )
            continue
        found[key] = (plain(element.body), number(attrs.get("y")),
                      element.offset, element.line)
    return found

def check_labels(series: list, doc: _Scanner, findings: list, name: str) -> None:
    bound = collect_bound_labels(doc, findings, name)
    declared = {s.name for s in series}

    for (label, end, role), (body, y, _offset, line) in sorted(
        bound.items(), key=lambda item: item[1][2]
    ):
        if label not in declared:
            findings.append(
                "%s:%d: a %s label names series %r, which no line declares — a label "
                "with no mark is not verifiable and reads as data"
                % (name, line, role, label)
            )
            continue
        if end not in ("from", "to"):
            findings.append(
                "%s:%d: label for series %r has data-end=%r, which is neither "
                "'from' nor 'to'" % (name, line, label, end)
            )
            continue
        if y is not None:
            sits_by = misplaced_row(series, label, end, y)
            if sits_by is not None:
                findings.append(
                    "%s:%d: the %s %s label for series %r is drawn at y=%g, nearer "
                    "%r's endpoint than its own — a label on the wrong row renames "
                    "the line"
                    % (name, line, end, role, label, y, sits_by)
                )

    for s in series:
        for end in ("from", "to"):
            value_entry = bound.get((s.name, end, "value"))
            if value_entry is None:
                findings.append(
                    "%s:%d: series %r prints no %s endpoint value — a slopegraph must "
                    "label both ends, or the reader has a slope and no magnitude"
                    % (name, s.line, s.name, end)
                )
            else:
                body, _y, _offset, line = value_entry
                shown, reason = printed_number(body)
                if shown is None:
                    findings.append(
                        "%s:%d: the %s endpoint label for %r %s (%r) — label both "
                        "endpoints with one complete value each"
                        % (name, line, end, s.name, reason, body[:28])
                    )
                elif abs(shown - s.value(end)) > VALUE_TOLERANCE:
                    findings.append(
                        "%s:%d: series %r prints %r at its %s endpoint but declares "
                        "%g — the label and the geometry must state one number"
                        % (name, line, s.name, body, end, s.value(end))
                    )
            name_entry = bound.get((s.name, end, "name"))
            if name_entry is None:
                findings.append(
                    "%s:%d: series %r has no %s name label (data-role=\"name\") — a "
                    "slopegraph names every series at both ends, and an unbound name "
                    "can be swapped with another row undetected"
                    % (name, s.line, s.name, end)
                )
                continue
            body, _y, _offset, line = name_entry
            if body != s.name:
                findings.append(
                    "%s:%d: a name label bound to series %r reads %r — the visible "
                    "name and the binding must agree"
                    % (name, line, s.name, body[:28])
                )

def check_captions(series: list, doc: _Scanner, findings: list, name: str) -> None:
    seen = {}
    for element in doc.texts:
        attrs = element.attrs
        end = attrs.get("data-axis")
        if end is None:
            continue
        if end not in ("from", "to"):
            findings.append(
                "%s:%d: a state caption has data-axis=%r, which is neither 'from' "
                "nor 'to'" % (name, element.line, end)
            )
            continue
        if end in seen:
            findings.append(
                "%s:%d: a second %r state caption — one axis, one caption"
                % (name, element.line, end)
            )
            continue
        seen[end] = (number(attrs.get("x")), plain(element.body),
                     attrs.get("data-state"), element.line)

    for end in ("from", "to"):
        if end not in seen:
            findings.append(
                "%s: no %r state caption (data-axis=%r) — an unbound caption pair can "
                "be swapped, which reverses the reading of the whole figure"
                % (name, end, end)
            )
            continue
        x, body, declared, line = seen[end]
        expected = series[0].axis_x(end)
        if x is None or abs(x - expected) > CAPTION_TOLERANCE:
            findings.append(
                "%s:%d: the %r state caption (%r) is drawn at x=%s but its axis is at "
                "x=%g — the captions are swapped or misplaced, which reverses the "
                "direction every slope is read in"
                % (name, line, end, body[:20],
                   "%g" % x if x is not None else "?", expected)
            )
        if declared is None:
            findings.append(
                "%s:%d: the %r state caption (%r) has no data-state — its visible "
                "text is unbound, so it can be exchanged with the other caption and "
                "nothing here would notice"
                % (name, line, end, body[:20])
            )
        elif body != declared:
            findings.append(
                "%s:%d: the %r state caption reads %r but declares data-state=%r — the "
                "visible caption and its binding must agree"
                % (name, line, end, body[:20], declared)
            )

    if len(seen) == 2:
        first, second = seen["from"], seen["to"]
        if first[1] and first[1] == second[1]:
            findings.append(
                "%s:%d: both state captions read %r — two states the reader cannot "
                "tell apart is not a comparison"
                % (name, second[3], first[1])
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
            "%s: presents as a slopegraph but could not be parsed as HTML (%s) — "
            "refusing to report OK on a file this checker could not read"
            % (path.name, doc.error)
        )
        return findings
    if declares_series(raw) and not any("data-series" in e.attrs for e in doc.lines):
        findings.append(
            "%s: declares data-series on a <line> but no complete <line> could be "
            "parsed — an unclosed attribute quote swallows the tag; fix the markup. "
            "Refusing to report OK on a file this checker could not read" % path.name
        )
        return findings
    series = parse_series(doc, findings, path.name)

    if len(series) < 2:
        findings.append(
            "%s: presents as a slopegraph but declares %d verifiable series — every "
            "line needs data-series with data-from and data-to. Refusing to report "
            "OK on a file this checker could not read" % (path.name, len(series))
        )
        return findings

    check_transforms(doc, findings, path.name)
    check_axes(series, findings, path.name)
    check_scale(series, findings, path.name)
    check_labels(series, doc, findings, path.name)
    check_captions(series, doc, findings, path.name)
    return findings

def check(path: Path) -> list:
    raw = path.read_text(encoding="utf-8")
    if not looks_like_slopegraph(path, raw):
        return []
    return check_source(path, raw)

def targets(args: argparse.Namespace) -> list:
    if args.all:
        return sorted(ASSET_DIR.glob("example-*.html"))
    return [Path(p) for p in args.paths]

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify slopegraph slopes against the values they are labelled with."
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument(
        "--all", action="store_true",
        help="check every shipped example that presents as a slopegraph",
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
        if not looks_like_slopegraph(path, raw):
            skipped += 1
            continue
        findings.extend(check_source(path, raw))
        checked += 1

    for finding in findings:
        print(finding)
    tail = " (%d file(s) skipped as out of scope)" % skipped if skipped else ""
    if findings:
        print("\n%d slopegraph finding(s) across %d file(s).%s"
              % (len(findings), checked, tail))
        return 1
    if not checked:
        print("OK slopegraph: no slopegraph found to check%s" % tail)
        return 0
    print("OK slopegraph: %d file(s), one shared scale on both axes, no transforms on "
          "verified geometry, and every printed value, name and caption bound to what "
          "it describes%s" % (checked, tail))
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
