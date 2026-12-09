#!/usr/bin/env python3
from __future__ import annotations

from css_property_scan import escaped_property_findings

import argparse
import html
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
ASSET_DIR = ROOT / "assets/diagram"

CIRCLE_RE = re.compile(r"<circle\b(?P<attrs>[^>]*?)/?>", re.IGNORECASE)
TEXT_RE = re.compile(r"<text\b(?P<attrs>[^>]*)>(?P<body>.*?)</text>", re.IGNORECASE | re.DOTALL)
COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)
NAMED_RE = re.compile(r"<(?P<tag>title|desc)\b[^>]*>(?P<body>.*?)</(?P=tag)>",
                      re.IGNORECASE | re.DOTALL)
GROUP_OPEN_RE = re.compile(r"<(?:g|svg)\b(?P<attrs>[^>]*?)(?P<selfclose>/?)>", re.IGNORECASE)
GROUP_CLOSE_RE = re.compile(r"</(?:g|svg)\s*>", re.IGNORECASE)
STYLE_RE = re.compile(r"<style\b[^>]*>(?P<body>.*?)</style>", re.IGNORECASE | re.DOTALL)
CSS_MOVES_MARK_RE = re.compile(
    r"(?:^|[{;}\n])\s*(?:-(?:webkit|moz|ms|o)-)?"
    r"(?P<prop>transform|translate|rotate|scale"
    r"|cx|cy|r|x|y"
    r"|offset(?:-(?:path|distance|position|anchor|rotate))?)"
    r"\s*:",
    re.IGNORECASE,
)
TAG_RE = re.compile(r"<[^>]+>")
NUMBER_RE = re.compile(
    r"[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?"
)
DIGIT_RE = re.compile(r"\d")

ATTR_RE = re.compile(
    r"""(?P<name>[\w:-]+)\s*=\s*(?P<quote>["'])(?P<value>.*?)(?P=quote)""",
    re.DOTALL,
)
DECLARES_VALUE_RE = re.compile(r"\bdata-value\s*=", re.IGNORECASE)

ACCENT_RE = re.compile(
    r"#bf4520\b|#f08a59\b|rgba\(\s*191\s*,\s*69\s*,\s*32\b|rgba\(\s*240\s*,\s*138\s*,\s*89\b",
    re.IGNORECASE,
)

RESIDUAL_TOLERANCE = 1.0
SAME_VALUE_TOLERANCE = 1.0
RADIUS_TOLERANCE = 0.01
VALUE_TOLERANCE = 0.001
TICK_TOLERANCE = 6.0
LABEL_TOLERANCE = 0.5
OVERLAP_SLACK = 0.5

MIN_DOTS, MAX_DOTS = 20, 300
MAX_NAMED = 6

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

class Dot:
    __slots__ = ("value", "cx", "cy", "r", "name", "fill", "accent", "offset")

    def __init__(self, value, cx, cy, r, name, fill, accent, offset):
        self.value = value
        self.cx, self.cy, self.r = cx, cy, r
        self.name = name
        self.fill = fill
        self.accent = accent
        self.offset = offset

def line_of(source: str, offset: int) -> int:
    return source.count("\n", 0, offset) + 1

def blank_comments(source: str) -> str:
    return COMMENT_RE.sub(lambda m: re.sub(r"[^\n]", " ", m.group(0)), source)

def attrs_of(raw: str) -> dict:
    found = {}
    for match in ATTR_RE.finditer(raw):
        name = match.group("name").lower()
        if name not in found:
            found[name] = html.unescape(match.group("value"))
    return found

def plain(body: str) -> str:
    return html.unescape(TAG_RE.sub("", body)).strip()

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

def named_text(source: str) -> str:
    return " ".join(plain(m.group("body")) for m in NAMED_RE.finditer(source)).casefold()

def looks_like_beeswarm(path: Path, source: str) -> bool:
    if path.name.startswith("example-beeswarm"):
        return True
    if DECLARES_VALUE_RE.search(source):
        for match in CIRCLE_RE.finditer(source):
            if DECLARES_VALUE_RE.search(match.group("attrs")):
                return True
    return "beeswarm" in named_text(source)

def transform_carrier(attrs: dict):
    if "transform" in attrs:
        return "transform=%r" % attrs["transform"]
    style = attrs.get("style")
    if style is not None:
        found = CSS_MOVES_MARK_RE.search(blank_css_strings(style))
        if found is not None:
            return "style=%r (the %s property)" % (style, found.group("prop").lower())
    return None

def transformed_spans(source: str) -> list:
    events = []
    for match in GROUP_OPEN_RE.finditer(source):
        if match.group("selfclose"):
            continue
        attrs = attrs_of(match.group("attrs"))
        how = None
        if "transform" in attrs:
            how = "an ancestor <g>/<svg> transform"
        elif transform_carrier(attrs) is not None:
            how = "an ancestor <g>/<svg> style transform"
        events.append((match.start(), 0, how))
    for match in GROUP_CLOSE_RE.finditer(source):
        events.append((match.start(), 1, None))
    events.sort(key=lambda event: (event[0], event[1]))
    stack, spans = [], []
    for position, kind, how in events:
        if kind == 0:
            stack.append((position, how))
        elif stack:
            start, was_transformed = stack.pop()
            if was_transformed:
                spans.append((start, position, was_transformed))
    for start, was_transformed in stack:
        if was_transformed:
            spans.append((start, len(source), was_transformed))
    return spans

def parse_dots(source: str, findings: list, name: str) -> list:
    dots = []
    for match in CIRCLE_RE.finditer(source):
        raw = match.group("attrs")
        attrs = attrs_of(raw)
        if "data-value" not in attrs:
            if DECLARES_VALUE_RE.search(raw):
                findings.append(
                    "%s:%d: a <circle> declares data-value but its attributes "
                    "could not be parsed — the checker will not silently skip "
                    "markup it cannot read. Use plain quoted attributes"
                    % (name, line_of(source, match.start()))
                )
            continue
        missing = [key for key in ("cx", "cy", "r") if key not in attrs]
        if missing:
            findings.append(
                "%s:%d: a dot declares data-value=%r but is missing %s — a dot "
                "must declare its value and all three drawn quantities or it "
                "cannot be verified"
                % (name, line_of(source, match.start()), attrs["data-value"],
                   ", ".join(missing))
            )
            continue
        parsed = [number(attrs[key]) for key in ("data-value", "cx", "cy", "r")]
        if any(value is None for value in parsed):
            findings.append(
                "%s:%d: a dot has a value or coordinate that is not a finite "
                "number — cannot verify its position"
                % (name, line_of(source, match.start()))
            )
            continue
        if parsed[3] <= 0:
            findings.append(
                "%s:%d: a dot has r=%g — a dot with no area is a mark the "
                "reader cannot see, and an invisible item is an omission the "
                "source line never counted"
                % (name, line_of(source, match.start()), parsed[3])
            )
            continue
        accent = bool(ACCENT_RE.search(attrs.get("stroke", "")))
        dots.append(Dot(parsed[0], parsed[1], parsed[2], parsed[3],
                        attrs.get("data-name"), attrs.get("fill"),
                        accent, match.start()))
    return dots

def check_transforms(source: str, findings: list, name: str) -> None:
    spans = transformed_spans(source)

    def enclosing(offset):
        for start, end, how in spans:
            if start <= offset <= end:
                return how
        return None

    def report(offset, what, how):
        findings.append(
            "%s:%d: %s carries %s — this checker validates raw cx/cy/r and x/y "
            "attributes, so a transform moves the rendered mark away from the "
            "number it was checked against. Bake the offset into the "
            "coordinates instead" % (name, line_of(source, offset), what, how)
        )

    def check_element(offset, attrs, what):
        how = transform_carrier(attrs)
        if how is None:
            how = enclosing(offset)
        if how is not None:
            report(offset, what, how)

    for match in CIRCLE_RE.finditer(source):
        attrs = attrs_of(match.group("attrs"))
        if "data-value" not in attrs:
            continue
        check_element(match.start(), attrs,
                      "the dot for value %s" % attrs["data-value"])

    for match in TEXT_RE.finditer(source):
        attrs = attrs_of(match.group("attrs"))
        if "data-name" not in attrs and "data-tick" not in attrs:
            continue
        kind = "tick" if "data-tick" in attrs else "label"
        check_element(match.start(), attrs, "a bound %s (%s)"
                      % (kind, plain(match.group("body"))[:20]))

    for match in STYLE_RE.finditer(source):
        found = CSS_MOVES_MARK_RE.search(blank_css_strings(match.group("body")))
        if found:
            findings.append(
                "%s:%d: a CSS `%s` declaration — this checker cannot tell "
                "which marks it applies to, and one that positions verified "
                "geometry invalidates every coordinate here. Remove it, or "
                "bake the offset into the coordinates"
                % (name, line_of(source, match.start("body") + found.start()),
                   found.group("prop").lower())
            )

def check_scale(dots: list, findings: list, source: str, name: str):
    groups: dict = {}
    for dot in dots:
        groups.setdefault(dot.value, []).append(dot)

    points = []
    for value, group in sorted(groups.items()):
        anchor = median([d.cx for d in group])
        for dot in group:
            if abs(dot.cx - anchor) > SAME_VALUE_TOLERANCE:
                findings.append(
                    "%s:%d: two dots declare the value %g but draw cx=%g and "
                    "cx=%g — dots sharing a value share a position, and their "
                    "dodge is perpendicular to the value axis, never along it"
                    % (name, line_of(source, dot.offset), value, dot.cx, anchor)
                )
        points.append((value, anchor))

    if len(points) < 2:
        findings.append(
            "%s: the value axis has no two distinct declared values, so its "
            "scale cannot be derived and no position on it is verifiable"
            % name
        )
        return None, None

    slope, intercept = fit(points)
    if slope == 0 or not all(map(math.isfinite, (slope, intercept))):
        findings.append(
            "%s: the value axis has a zero or non-finite scale — distinct "
            "values must map to distinct finite positions" % name
        )
        return None, None
    if len(points) >= 4:
        for index, (value, drawn) in enumerate(points):
            peers = points[:index] + points[index + 1:]
            peer_slope, peer_intercept = fit(peers)
            if peer_slope is None:
                continue
            expected = peer_slope * value + peer_intercept
            if abs(drawn - expected) > RESIDUAL_TOLERANCE:
                offender = groups[value][0]
                findings.append(
                    "%s:%d: the dot for value %g draws cx=%g where the shared "
                    "scale its peers describe puts it at %.1f — off by %.1f px. "
                    "Crowding is data; overlap is resolved by the dodge, never "
                    "by moving a dot along the value axis"
                    % (name, line_of(source, offender.offset), value, drawn,
                       expected, abs(drawn - expected))
                )
    return slope, intercept

def check_overlap(dots: list, findings: list, source: str, name: str) -> None:
    ordered = sorted(dots, key=lambda d: d.cx)
    for index, a in enumerate(ordered):
        for b in ordered[index + 1:]:
            if b.cx - a.cx >= a.r + b.r:
                break
            gap = math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.r + b.r)
            if gap < -OVERLAP_SLACK:
                findings.append(
                    "%s:%d: the dots for values %g and %g overlap by %.1f px — "
                    "crowded dots dodge perpendicular to the value axis so "
                    "density reads as thickness, never as a darker overprint"
                    % (name, line_of(source, a.offset), a.value, b.value, -gap)
                )

def check_radius(dots: list, findings: list, source: str, name: str) -> None:
    shared = median([d.r for d in dots])
    for dot in dots:
        if abs(dot.r - shared) > RADIUS_TOLERANCE:
            findings.append(
                "%s:%d: the dot for value %g has r=%g against the figure's "
                "shared r=%g — one radius for every dot, focal included. Size "
                "as a second encoding is a bubble chart, and this is not one"
                % (name, line_of(source, dot.offset), dot.value, dot.r, shared)
            )

def check_ink(dots: list, findings: list, source: str, name: str) -> None:
    fills: dict = {}
    for dot in dots:
        if dot.accent:
            continue
        if dot.fill is None:
            findings.append(
                "%s:%d: the dot for value %g declares no fill attribute — the "
                "one-ink rule can only be checked against a fill declared on "
                "the mark itself"
                % (name, line_of(source, dot.offset), dot.value)
            )
            continue
        fills.setdefault(re.sub(r"\s+", "", dot.fill).casefold(), []).append(dot)
    if len(fills) > 1:
        majority = max(fills.values(), key=len)
        for group in fills.values():
            if group is majority:
                continue
            for dot in group:
                findings.append(
                    "%s:%d: the dot for value %g has fill=%r while the swarm's "
                    "shared ink is %r — one fill for every non-focal dot, "
                    "because tone would read as a value and the only honest "
                    "density cue is thickness"
                    % (name, line_of(source, dot.offset), dot.value, dot.fill,
                       majority[0].fill)
                )

def check_focal(dots: list, findings: list, source: str, name: str) -> None:
    accented = [d for d in dots if d.accent]
    for extra in accented[1:]:
        findings.append(
            "%s:%d: the dot for value %g also carries the accent stroke — one "
            "accent dot max (the dot for value %g already has it). A second "
            "focal mark is a second editorial claim"
            % (name, line_of(source, extra.offset), extra.value,
               accented[0].value)
        )

def check_labels(dots: list, source: str, findings: list, name: str) -> None:
    named = [d for d in dots if d.name is not None]
    if len(named) > MAX_NAMED:
        findings.append(
            "%s: %d dots carry data-name against a budget of %d — label the "
            "focal dot and the outliers a reader will look for; past that the "
            "tail is a list, not a story" % (name, len(named), MAX_NAMED)
        )
    positions: dict = {}
    ambiguous = set()
    for dot in named:
        if not dot.name.strip():
            findings.append(
                "%s:%d: a dot declares an empty data-name — identity must be "
                "a name a label can be bound to, and an empty one binds "
                "nothing while satisfying every check that looks for a name"
                % (name, line_of(source, dot.offset))
            )
            ambiguous.add(dot.name)
            continue
        if dot.name in positions:
            findings.append(
                "%s:%d: a second dot declares data-name %r — one name, one "
                "mark. Two dots sharing a name collapse into one entry, so a "
                "single label satisfies both and neither position is checked"
                % (name, line_of(source, dot.offset), dot.name)
            )
            ambiguous.add(dot.name)
            continue
        positions[dot.name] = dot.cx
    for collided in ambiguous:
        positions.pop(collided, None)

    seen = set()
    for match in TEXT_RE.finditer(source):
        attrs = attrs_of(match.group("attrs"))
        label = attrs.get("data-name")
        if label is None:
            continue
        if label in ambiguous:
            continue
        offset = match.start()
        body = plain(match.group("body"))
        if label not in positions:
            findings.append(
                "%s:%d: a label names dot %r, which no circle declares — a "
                "label with no mark is not verifiable and reads as data"
                % (name, line_of(source, offset), label)
            )
            continue
        if label in seen:
            findings.append(
                "%s:%d: a second label for dot %r — one dot, one label, or the "
                "figure states two things about one mark"
                % (name, line_of(source, offset), label)
            )
            continue
        seen.add(label)
        if body.casefold() != label.casefold():
            findings.append(
                "%s:%d: a label bound to dot %r reads %r — the visible text "
                "and the binding must agree"
                % (name, line_of(source, offset), label, body[:28])
            )
            continue
        x = number(attrs.get("x"))
        if x is None:
            findings.append(
                "%s:%d: the label for dot %r has no readable x, so its "
                "placement cannot be checked"
                % (name, line_of(source, offset), label)
            )
            continue
        own = abs(x - positions[label])
        for other, other_x in positions.items():
            if other != label and abs(x - other_x) < own - LABEL_TOLERANCE:
                findings.append(
                    "%s:%d: the label for dot %r is drawn at x=%g, nearer "
                    "%r's position on the value axis than its own — a label "
                    "on the wrong dot renames the mark"
                    % (name, line_of(source, offset), label, x, other)
                )
                break
    for dot in named:
        if dot.name in ambiguous:
            continue
        if dot.name not in seen:
            findings.append(
                "%s:%d: dot %r declares data-name but no label is bound to it "
                "— a name the reader never sees is a binding nothing can "
                "cross-check" % (name, line_of(source, dot.offset), dot.name)
            )

def check_ticks(scale, source: str, findings: list, name: str) -> None:
    ticks = []
    for match in TEXT_RE.finditer(source):
        attrs = attrs_of(match.group("attrs"))
        axis = attrs.get("data-tick")
        if axis is None:
            continue
        offset = match.start()
        if axis != "x":
            findings.append(
                "%s:%d: a tick label has data-tick=%r — a beeswarm has one "
                "value axis (data-tick=\"x\"); the swarm axis has no scale to "
                "tick" % (name, line_of(source, offset), axis)
            )
            continue
        declared = number(attrs.get("data-value"))
        if declared is None:
            findings.append(
                "%s:%d: a tick has no readable data-value — an unbound axis "
                "number is the cheapest way to relabel a whole chart"
                % (name, line_of(source, offset))
            )
            continue
        body = plain(match.group("body"))
        shown, reason = printed_number(body)
        if shown is None:
            findings.append(
                "%s:%d: the tick for %g %s (%r) — print one complete number "
                "per tick" % (name, line_of(source, offset), declared, reason,
                              body[:28])
            )
            continue
        if abs(shown - declared) > VALUE_TOLERANCE:
            findings.append(
                "%s:%d: a tick prints %r but declares %g — the label and the "
                "binding must state one number"
                % (name, line_of(source, offset), body[:28], declared)
            )
            continue
        position = number(attrs.get("x"))
        if position is None:
            findings.append(
                "%s:%d: the tick for %g has no readable position"
                % (name, line_of(source, offset), declared)
            )
            continue
        ticks.append((declared, position, offset))

    if len({value for value, _pos, _off in ticks}) < 2:
        findings.append(
            "%s: the value axis binds %d distinct tick value(s) — an axis "
            "needs at least two bound ticks (data-tick/data-value) or its "
            "printed scale is unverifiable against the drawn one"
            % (name, len({v for v, _p, _o in ticks}))
        )
        return
    slope, intercept = scale
    if slope is None:
        return
    for value, position, offset in ticks:
        expected = slope * value + intercept
        if abs(position - expected) > TICK_TOLERANCE:
            findings.append(
                "%s:%d: the tick for %g is drawn at %g but the scale the dots "
                "themselves describe puts that value at %.1f — the printed "
                "axis and the drawn positions disagree, so every reading off "
                "this axis is wrong"
                % (name, line_of(source, offset), value, position, expected)
            )

def check_source(path: Path, raw: str) -> list:
    escaped = escaped_property_findings(raw)
    if escaped:
        return [f"{path.name}: {finding}" for finding in escaped]
    """Findings for one already-read document."""
    source = blank_comments(raw)
    findings: list = []
    dots = parse_dots(source, findings, path.name)

    distinct = len({d.value for d in dots})
    if len(dots) < 4 or distinct < 4:
        findings.append(
            "%s: presents as a beeswarm but declares %d verifiable dot(s) on "
            "%d distinct value(s) — each dot needs data-value, cx, cy and r, "
            "and the leave-one-out scale test needs four distinct values. "
            "Refusing to report OK on a file this checker could not read"
            % (path.name, len(dots), distinct)
        )
        return findings

    if len(dots) > MAX_DOTS:
        findings.append(
            "%s: %d dots against a budget of %d-%d — past the ceiling the "
            "packing outgrows the band and the swarm reads as texture; bin "
            "into a histogram instead" % (path.name, len(dots), MIN_DOTS,
                                          MAX_DOTS)
        )
    elif len(dots) < MIN_DOTS:
        findings.append(
            "%s: %d dots against a budget of %d-%d — below the floor there is "
            "no distribution to swarm, and a strip of labeled points or a "
            "table says it shorter" % (path.name, len(dots), MIN_DOTS,
                                       MAX_DOTS)
        )

    check_transforms(source, findings, path.name)
    scale = check_scale(dots, findings, source, path.name)
    check_overlap(dots, findings, source, path.name)
    check_radius(dots, findings, source, path.name)
    check_ink(dots, findings, source, path.name)
    check_focal(dots, findings, source, path.name)
    check_labels(dots, source, findings, path.name)
    check_ticks(scale, source, findings, path.name)
    return findings

def check(path: Path) -> list:
    raw = path.read_text(encoding="utf-8")
    if not looks_like_beeswarm(path, raw):
        return []
    return check_source(path, raw)

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify beeswarm dot positions against the values they declare."
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument(
        "--all", action="store_true",
        help="check every shipped example that presents as a beeswarm",
    )
    args = parser.parse_args()
    if not args.all and not args.paths:
        parser.print_help()
        return 2

    if args.all:
        targets = sorted(ASSET_DIR.glob("example-*.html"))
    else:
        targets = [Path(p) for p in args.paths]

    findings: list = []
    checked = 0
    skipped = 0
    for path in targets:
        if not path.is_file():
            print("error: %s is not a readable file" % path, file=sys.stderr)
            return 2
        try:
            raw = path.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as error:
            print("error: cannot read %s: %s" % (path, error), file=sys.stderr)
            return 2
        if not looks_like_beeswarm(path, raw):
            skipped += 1
            continue
        findings.extend(check_source(path, raw))
        checked += 1

    for finding in findings:
        print(finding)
    tail = " (%d file(s) skipped as out of scope)" % skipped if skipped else ""
    if findings:
        print("\n%d beeswarm finding(s) across %d file(s).%s"
              % (len(findings), checked, tail))
        return 1
    if not checked:
        print("OK beeswarm: no beeswarm found to check%s" % tail)
        return 0
    print("OK beeswarm: %d file(s), every dot exactly at its value on one shared "
          "scale, no overprinted pair, one radius and one non-focal ink, at most "
          "one accent dot, and every bound label and tick agreeing with the mark "
          "it describes%s" % (checked, tail))
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
