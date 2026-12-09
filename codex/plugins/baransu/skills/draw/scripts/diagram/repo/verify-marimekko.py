#!/usr/bin/env python3
from __future__ import annotations

from css_property_scan import escaped_property_findings

import argparse
import html
import math
import re
import sys
import unicodedata
from html.parser import HTMLParser
from pathlib import Path
from html_comments import TokenizerComments

ROOT = Path(__file__).resolve().parent.parent.parent.parent
ASSET_DIR = ROOT / "assets/diagram"

CSS_MOVES_MARK_RE = re.compile(
    r"(?:^|[{;}\n])\s*(?:-(?:webkit|moz|ms|o)-)?"
    r"(?P<prop>transform|translate|rotate|scale"
    r"|x|y|cx|cy|r|width|height"
    r"|offset(?:-(?:path|distance|position|anchor|rotate))?)"
    r"\s*:",
    re.IGNORECASE,
)
CSS_SIZE_PROPS = ("width", "height")
HTML_COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)
NUMBER_RE = re.compile(
    r"[-+]?(?:\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?"
)
DECLARES_SEGMENT_RE = re.compile(r"\bdata-segment\s*=", re.IGNORECASE)
ACCENT_RE = re.compile(
    r"#bf4520\b|#f08a59\b|rgba\(\s*191\s*,\s*69\s*,\s*32\b|rgba\(\s*240\s*,\s*138\s*,\s*89\b",
    re.IGNORECASE,
)

SHARE_TOLERANCE = 8.0
EDGE_TOLERANCE = 0.5
ANCHOR_TOLERANCE = 1.0
CAPTION_TOLERANCE = 0.5
PERCENT_TOLERANCE = 1.0
AMOUNT_TOLERANCE = 0.001
MARKER_EPSILON = 0.01

MONO_ADVANCE = 0.62
SANS_ADVANCE = 0.60
WIDE_ADVANCE = 1.00
ASCENT = 0.74

GROUP_TAGS = ("g", "svg")
BODY_TAGS = ("text", "title", "desc", "style")
ROLES = ("label", "caption", "key")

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

    __slots__ = ("tag", "attrs", "line", "body", "ancestor")

    def __init__(self, tag, attrs, line, ancestor):
        self.tag = tag
        self.attrs = attrs
        self.line = line
        self.body = ""
        self.ancestor = ancestor

class Segment:
    __slots__ = ("column", "series", "amount", "x", "y", "w", "h", "line", "accent", "element")

    def __init__(self, column, series, amount, x, y, w, h, line, accent, element):
        self.column, self.series, self.amount = column, series, amount
        self.x, self.y, self.w, self.h = x, y, w, h
        self.line, self.accent, self.element = line, accent, element

    @property
    def right(self):
        return self.x + self.w

    @property
    def bottom(self):
        return self.y + self.h

    @property
    def area(self):
        return self.w * self.h

    def contains(self, px, py, slack=0.0):
        return (self.x - slack <= px <= self.right + slack
                and self.y - slack <= py <= self.bottom + slack)

class Column:
    __slots__ = ("name", "segments", "x", "w", "top", "bottom", "line")

    def __init__(self, name, segments):
        self.name = name
        self.segments = sorted(segments, key=lambda s: s.y)
        self.x = self.segments[0].x
        self.w = self.segments[0].w
        self.top = min(s.y for s in self.segments)
        self.bottom = max(s.bottom for s in self.segments)
        self.line = self.segments[0].line

    @property
    def right(self):
        return self.x + self.w

    @property
    def centre(self):
        return self.x + self.w / 2.0

    @property
    def height(self):
        return self.bottom - self.top

    @property
    def total(self):
        return sum(s.amount for s in self.segments)

def first_wins(attrs) -> dict:
    seen = {}
    for name, value in attrs:
        seen.setdefault(name, "" if value is None else value)
    return seen

class _Scanner(TokenizerComments, HTMLParser):
    def __init__(self, source: str):
        super().__init__(convert_charrefs=True)
        self.rects: list = []
        self.circles: list = []
        self.texts: list = []
        self.named: list = []
        self.styles: list = []
        self.segment_carriers = 0
        self.error = None
        self._groups: list = []
        self._open: list = []
        try:
            self.feed(source)
            self.close()
        except Exception as exc:
            self.error = "%s: %s" % (type(exc).__name__, exc)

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
        if "data-segment" in attrs:
            self.segment_carriers += 1
        if tag in GROUP_TAGS:
            if not closes:
                how = None
                if "transform" in attrs:
                    how = "an ancestor <g>/<svg> transform"
                elif transform_carrier(attrs) is not None:
                    how = "an ancestor <g>/<svg> style transform"
                self._groups.append((tag, how))
            return
        if tag not in ("rect", "circle") and tag not in BODY_TAGS:
            return
        element = Element(tag, attrs, self.getpos()[0], self._ancestor())
        if tag == "rect":
            self.rects.append(element)
            return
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

def transform_carrier(attrs: dict):
    if "transform" in attrs:
        return "transform=%r" % attrs["transform"]
    style = attrs.get("style")
    if style is not None:
        found = CSS_MOVES_MARK_RE.search(blank_css_comments(blank_css_strings(style)))
        if found is not None:
            return "style=%r (the %s property)" % (style, found.group("prop").lower())
    return None

def blank_css_comments(css: str) -> str:
    return blank_comments_outside_strings(css)

def strip_html_comments(source: str) -> str:
    return HTML_COMMENT_RE.sub(" ", source)

def selector_reaches_segment(selector: str, segments: list) -> bool:
    for alternative in selector.split(","):
        if re.search(r"\brect\b|\*", alternative, re.IGNORECASE):
            return True
        compounds = [part for part in re.split(r"[\s>+~]+", alternative.strip()) if part]
        if not compounds:
            continue
        subject = re.sub(r"::?[\w-]+(?:\([^)]*\))?", "", compounds[-1])
        if re.match(r"[A-Za-z]", subject):
            continue
        classes = set(re.findall(r"\.([\w-]+)", subject))
        ids = set(re.findall(r"#([\w-]+)", subject))
        names = {name.lower() for name in re.findall(r"\[\s*([\w-]+)", subject)}
        for segment in segments:
            attrs = segment.element.attrs
            if (classes & set(attrs.get("class", "").split())
                    or attrs.get("id") in ids
                    or names & set(attrs)):
                return True
    return False

def css_geometry_declaration(css: str, segments: list):
    for found in CSS_MOVES_MARK_RE.finditer(css):
        if found.group("prop").lower() not in CSS_SIZE_PROPS:
            return found
        start = found.start("prop")
        opened = css.rfind("{", 0, start)
        if opened < 0:
            continue
        previous = max(css.rfind("}", 0, opened), css.rfind("{", 0, opened))
        if selector_reaches_segment(css[previous + 1:opened], segments):
            return found
    return None

def declares_segment_rect(doc: _Scanner) -> bool:
    return any("data-segment" in element.attrs for element in doc.rects)

def raw_declares_segment(source: str) -> bool:
    return DECLARES_SEGMENT_RE.search(strip_html_comments(source)) is not None

def plain(body: str) -> str:
    return " ".join(body.split())

def number(value):
    if value is None:
        return None
    try:
        parsed = float(str(value).replace(",", ""))
    except (TypeError, ValueError):
        return None
    return parsed if math.isfinite(parsed) else None

def printed_numbers(body: str) -> list:
    found = []
    for match in NUMBER_RE.finditer(body):
        value = number(match.group())
        if value is None:
            continue
        rest = body[match.end():].lstrip()
        found.append((value, rest.startswith("%")))
    return found

def estimated_advance(text: str, mono: bool) -> float:
    narrow = MONO_ADVANCE if mono else SANS_ADVANCE
    advance = 0.0
    for char in text:
        if unicodedata.category(char) in {"Mn", "Me"}:
            continue
        advance += WIDE_ADVANCE if unicodedata.east_asian_width(char) in {"W", "F"} else narrow
    return advance

def label_extent(attrs: dict, body: str):
    x, y = number(attrs.get("x")), number(attrs.get("y"))
    size = number(attrs.get("font-size", "12"))
    text = plain(body)
    if x is None or y is None or size is None or not text:
        return None
    mono = "mono" in attrs.get("font-family", "").lower()
    width = size * estimated_advance(text, mono)
    anchor = attrs.get("text-anchor", "start")
    left = x - width / 2 if anchor == "middle" else x - width if anchor == "end" else x
    return (left, y - size * ASCENT, left + width, y)

def named_text(doc: _Scanner) -> str:
    return " ".join(plain(element.body) for element in doc.named).casefold()

def looks_like_marimekko(path: Path, source: str) -> bool:
    if path.name.startswith("example-marimekko"):
        return True
    doc = parse_document(source)
    if declares_segment_rect(doc):
        return True
    if doc.segment_carriers == 0 and raw_declares_segment(source):
        return True
    described = named_text(doc)
    return "marimekko" in described or "mekko" in described or "mosaic chart" in described

def parse_segments(doc: _Scanner, findings: list, name: str) -> list:
    segments = []
    seen = {}
    for element in doc.rects:
        attrs = element.attrs
        series = attrs.get("data-segment")
        if series is None:
            continue
        line = element.line
        column = attrs.get("data-column")
        if not series or not column:
            findings.append(
                "%s:%d: a segment rect must name both its column (data-column) and "
                "its series (data-segment), and neither may be empty"
                % (name, line)
            )
            continue
        if "data-amount" not in attrs:
            findings.append(
                "%s:%d: segment %s × %s declares no data-amount — every segment "
                "states its amount or its width, height and area are unverifiable"
                % (name, line, column, series)
            )
            continue
        amount = number(attrs["data-amount"])
        if amount is None or amount <= 0:
            findings.append(
                "%s:%d: segment %s × %s declares data-amount=%r — an amount is a "
                "finite positive number; a series absent from a column is omitted, "
                "never drawn at zero" % (name, line, column, series, attrs["data-amount"])
            )
            continue
        geometry = [number(attrs.get(key)) for key in ("x", "y", "width", "height")]
        if any(value is None for value in geometry) or geometry[2] <= 0 or geometry[3] <= 0:
            findings.append(
                "%s:%d: segment %s × %s has missing or unparseable x/y/width/height — "
                "a rect this checker cannot measure is a finding, not a pass"
                % (name, line, column, series)
            )
            continue
        key = (column, series)
        if key in seen:
            findings.append(
                "%s:%d: a second rect declares segment %s × %s (first at line %d) — one "
                "segment, one rect, or the figure states two amounts for one cell"
                % (name, line, column, series, seen[key])
            )
            continue
        seen[key] = line
        accent = bool(ACCENT_RE.search(attrs.get("stroke", "")))
        segments.append(Segment(column, series, amount, *geometry, line, accent, element))
    return segments

def group_columns(segments: list, findings: list, name: str) -> list:
    by_name: dict = {}
    for segment in segments:
        by_name.setdefault(segment.column, []).append(segment)
    columns = []
    for column_name, members in by_name.items():
        column = Column(column_name, members)
        for segment in column.segments:
            if abs(segment.x - column.x) > EDGE_TOLERANCE or abs(segment.w - column.w) > EDGE_TOLERANCE:
                findings.append(
                    "%s:%d: segment %s × %s spans x %g–%g but its column's first segment "
                    "spans %g–%g — every segment is the full width of its column, "
                    "because width is the column's share and belongs to no one segment"
                    % (name, segment.line, column.name, segment.series,
                       segment.x, segment.right, column.x, column.right)
                )
        columns.append(column)
    return sorted(columns, key=lambda c: c.x)

def is_bound(attrs: dict) -> bool:
    return "data-column" in attrs or "data-segment" in attrs or "data-role" in attrs

def check_transforms(doc: _Scanner, segments: list, findings: list, name: str) -> None:

    def report(element, what, how):
        findings.append(
            "%s:%d: %s carries %s — this checker validates raw rect and label "
            "coordinates, so a transform moves the rendered mark away from the "
            "number it was checked against. Bake the offset into the coordinates "
            "instead" % (name, element.line, what, how)
        )

    def check_element(element, what):
        how = transform_carrier(element.attrs)
        if how is None:
            how = element.ancestor
        if how is not None:
            report(element, what, how)

    for segment in segments:
        check_element(segment.element, "segment %s × %s" % (segment.column, segment.series))

    for element in doc.texts:
        if is_bound(element.attrs):
            check_element(element, "a bound label (%s)" % plain(element.body)[:20])

    for element in doc.styles:
        css = blank_css_comments(blank_css_strings(element.body))
        found = css_geometry_declaration(css, segments)
        if found:
            findings.append(
                "%s:%d: a CSS `%s` declaration — this checker cannot tell which "
                "marks it applies to, and one that positions verified geometry "
                "invalidates every coordinate here. Remove it, or bake the offset "
                "into the coordinates"
                % (name, element.line + css.count("\n", 0, found.start()),
                   found.group("prop").lower())
            )

def check_plot(columns: list, findings: list, name: str) -> bool:
    ok = True
    reference = columns[0]
    for column in columns[1:]:
        if abs(column.top - reference.top) > EDGE_TOLERANCE or \
                abs(column.bottom - reference.bottom) > EDGE_TOLERANCE:
            findings.append(
                "%s:%d: column %r spans y %g–%g but column %r spans %g–%g — every "
                "column is the full plot height, so a segment's height is always "
                "a share of its own column. A shorter column is a share of nothing"
                % (name, column.line, column.name, column.top, column.bottom,
                   reference.name, reference.top, reference.bottom)
            )
            ok = False
    gutters = []
    for left, right in zip(columns, columns[1:]):
        gap = right.x - left.right
        if gap < -EDGE_TOLERANCE:
            findings.append(
                "%s:%d: column %r starts at x=%g, %g px inside column %r (which ends at "
                "x=%g) — columns never overlap; the overlap is width stolen from one "
                "and given to the other"
                % (name, right.line, right.name, right.x, -gap, left.name, left.right)
            )
            ok = False
            continue
        gutters.append((gap, right))
    if gutters:
        reference_gap = gutters[0][0]
        for gap, column in gutters[1:]:
            if abs(gap - reference_gap) > EDGE_TOLERANCE:
                findings.append(
                    "%s:%d: the gutter before column %r is %g px but the first gutter "
                    "is %g px — one constant gutter, or a widened gap reads as a "
                    "narrower column"
                    % (name, column.line, column.name, gap, reference_gap)
                )
                ok = False
    return ok

def check_tiling(columns: list, findings: list, name: str) -> None:
    for column in columns:
        for below, above in zip(column.segments, column.segments[1:]):
            gap = above.y - below.bottom
            if abs(gap) > EDGE_TOLERANCE:
                findings.append(
                    "%s:%d: segment %s × %s starts %g px %s the end of %s × %s — "
                    "segments tile their column with no gaps and no overlaps, so "
                    "every height stays a share of the column and no series is "
                    "padded or dropped silently"
                    % (name, above.line, column.name, above.series, abs(gap),
                       "below" if gap > 0 else "above", column.name, below.series)
                )

def relative(drawn: float, declared: float) -> float:
    return (drawn - declared) / declared * 100.0

def check_shares(columns: list, findings: list, name: str) -> None:
    grand_total = sum(column.total for column in columns)
    width_total = sum(column.w for column in columns)
    area_total = sum(segment.area for column in columns for segment in column.segments)
    for column in columns:
        declared = column.total / grand_total * 100.0
        drawn = column.w / width_total * 100.0
        drift = relative(drawn, declared)
        if abs(drift) > SHARE_TOLERANCE:
            findings.append(
                "%s:%d: column %r is %g px wide, %.2f%% of the column width, but its "
                "%g of %g total is %.2f%% — %+.1f%% relative. Width is the column's "
                "share of the whole; resize the column, never the number"
                % (name, column.line, column.name, column.w, drawn, column.total,
                   grand_total, declared, drift)
            )
        for segment in column.segments:
            declared_h = segment.amount / column.total * 100.0
            drawn_h = segment.h / column.height * 100.0
            drift = relative(drawn_h, declared_h)
            if abs(drift) > SHARE_TOLERANCE:
                findings.append(
                    "%s:%d: segment %s × %s is %g px tall, %.2f%% of its column, but "
                    "%g of the column's %g is %.2f%% — %+.1f%% relative. Height is the "
                    "share within the column; resize the segment, never the number"
                    % (name, segment.line, column.name, segment.series, segment.h,
                       drawn_h, segment.amount, column.total, declared_h, drift)
                )
            declared_a = segment.amount / grand_total * 100.0
            drawn_a = segment.area / area_total * 100.0
            drift = relative(drawn_a, declared_a)
            if abs(drift) > SHARE_TOLERANCE:
                findings.append(
                    "%s:%d: segment %s × %s draws %.2f%% of the area but %g of %g is "
                    "%.2f%% of the whole — %+.1f%% relative. Area is the joint share, "
                    "the one reading a marimekko exists to give"
                    % (name, segment.line, column.name, segment.series, drawn_a,
                       segment.amount, grand_total, declared_a, drift)
                )

def check_series_order(columns: list, findings: list, name: str) -> None:
    before: dict = {}
    for column in columns:
        order = [segment.series for segment in column.segments]
        for i, earlier in enumerate(order):
            for later in order[i + 1:]:
                if (later, earlier) in before:
                    findings.append(
                        "%s:%d: column %r draws %r above %r, but column %r draws them "
                        "the other way round — one fixed series order in every column, "
                        "or a row cannot be read across the figure"
                        % (name, column.line, column.name, earlier, later,
                           before[(later, earlier)])
                    )
                before.setdefault((earlier, later), column.name)

def check_accent(segments: list, findings: list, name: str) -> None:
    accented = [segment for segment in segments if segment.accent]
    for extra in accented[1:]:
        findings.append(
            "%s:%d: segment %s × %s also carries the accent stroke — one focal "
            "segment max (%s × %s already has it). A second accent is a second "
            "claim about what the figure is about"
            % (name, extra.line, extra.column, extra.series,
               accented[0].column, accented[0].series)
        )

def check_labels(doc: _Scanner, columns: list, findings: list, name: str) -> None:
    by_key = {(s.column, s.series): s for c in columns for s in c.segments}
    by_column = {column.name: column for column in columns}
    series = {s.series for c in columns for s in c.segments}
    grand_total = sum(column.total for column in columns)
    captions: dict = {}
    keys: dict = {}

    for element in doc.texts:
        attrs = element.attrs
        if not is_bound(attrs):
            continue
        line, body = element.line, plain(element.body)
        role = attrs.get("data-role")
        if role not in ROLES:
            findings.append(
                "%s:%d: a bound text (%r) declares data-role=%r — a bound string is a "
                "segment label, a column caption or a series key, or it cannot be "
                "checked against anything" % (name, line, body[:24], role)
            )
            continue

        if role == "label":
            key = (attrs.get("data-column"), attrs.get("data-segment"))
            segment = by_key.get(key)
            if segment is None:
                findings.append(
                    "%s:%d: label %r binds segment %s × %s, which no rect declares — a "
                    "label with no segment is not verifiable and reads as data"
                    % (name, line, body[:24], key[0], key[1])
                )
                continue
            x, y = number(attrs.get("x")), number(attrs.get("y"))
            if x is None or y is None or not segment.contains(x, y, ANCHOR_TOLERANCE):
                findings.append(
                    "%s:%d: label %r is anchored at (%s, %s), outside the %gx%g segment "
                    "%s × %s it binds — a label sits inside the segment it names"
                    % (name, line, body[:24],
                       "%g" % x if x is not None else "?", "%g" % y if y is not None else "?",
                       segment.w, segment.h, segment.column, segment.series)
                )
                continue
            extent = label_extent(attrs, element.body)
            if extent is not None:
                left, top, right, bottom = extent
                overflow = {"left": segment.x - left, "top": segment.y - top,
                            "right": right - segment.right, "bottom": bottom - segment.bottom}
                breached = {side: over for side, over in overflow.items() if over > ANCHOR_TOLERANCE}
                if breached:
                    detail = " / ".join("%.1f %s" % (over, side) for side, over in breached.items())
                    findings.append(
                        "%s:%d: label %r overflows its %gx%g segment %s × %s by %s — drop "
                        "the label and name the segment in the legend; never widen the "
                        "segment to fit it"
                        % (name, line, body[:24], segment.w, segment.h,
                           segment.column, segment.series, detail)
                    )
            column = by_column[segment.column]
            within = segment.amount / column.total * 100.0
            for value, is_percent in printed_numbers(body):
                if is_percent:
                    if abs(value - within) > PERCENT_TOLERANCE:
                        findings.append(
                            "%s:%d: label %r prints %g%% but segment %s × %s is %.1f%% of "
                            "its column — the label and the amount must state one fact"
                            % (name, line, body[:24], value, segment.column,
                               segment.series, within)
                        )
                elif abs(value - segment.amount) > AMOUNT_TOLERANCE:
                    findings.append(
                        "%s:%d: label %r prints %g but segment %s × %s declares "
                        "data-amount=%g — the label and the amount must state one fact"
                        % (name, line, body[:24], value, segment.column,
                           segment.series, segment.amount)
                    )

        elif role == "caption":
            column = by_column.get(attrs.get("data-column"))
            if column is None:
                findings.append(
                    "%s:%d: caption %r binds column %r, which no segment declares"
                    % (name, line, body[:24], attrs.get("data-column"))
                )
                continue
            if column.name in captions:
                findings.append(
                    "%s:%d: a second caption for column %r — one column, one caption"
                    % (name, line, column.name)
                )
                continue
            captions[column.name] = line
            x = number(attrs.get("x"))
            if x is None or abs(x - column.centre) > CAPTION_TOLERANCE:
                findings.append(
                    "%s:%d: the caption for column %r is anchored at x=%s but the column "
                    "is centred at x=%g — a caption off its column renames the column "
                    "beside it" % (name, line, column.name,
                                   "%g" % x if x is not None else "?", column.centre)
                )
            if column.name not in body:
                findings.append(
                    "%s:%d: the caption for column %r reads %r, which does not name that "
                    "column — bind the visible name, or a caption can label the wrong "
                    "column while its data-column stays right"
                    % (name, line, column.name, body[:24])
                )
            share = column.total / grand_total * 100.0
            for value, is_percent in printed_numbers(body):
                if is_percent and abs(value - share) > PERCENT_TOLERANCE:
                    findings.append(
                        "%s:%d: the caption for column %r prints %g%% but the column is "
                        "%.1f%% of the whole — the caption and the amounts must state "
                        "one fact" % (name, line, column.name, value, share)
                    )

        elif role == "key":
            label = attrs.get("data-segment")
            if label not in series:
                findings.append(
                    "%s:%d: legend key %r names series %r, which no segment declares"
                    % (name, line, body[:24], label)
                )
                continue
            if label in keys:
                findings.append(
                    "%s:%d: a second legend key for series %r — one series, one key"
                    % (name, line, label)
                )
                continue
            keys[label] = line
            if label not in body:
                findings.append(
                    "%s:%d: the legend key for series %r reads %r, which does not name "
                    "it — bind the visible name as well as the series"
                    % (name, line, label, body[:24])
                )

    for column in columns:
        if column.name not in captions:
            findings.append(
                "%s:%d: column %r has no caption (a <text> with data-role=\"caption\" and "
                "data-column) — every column is named, or the reader cannot say what "
                "a width belongs to" % (name, column.line, column.name)
            )
    for label in sorted(series):
        if label not in keys:
            findings.append(
                "%s: series %r has no legend key (a <text> with data-role=\"key\" and "
                "data-segment) — every series is named once, or a row can be dropped "
                "from the reading silently" % (name, label)
            )

def check_markers(doc: _Scanner, segments: list, findings: list, name: str) -> None:
    for element in doc.circles:
        attrs = element.attrs
        cx, cy, radius = number(attrs.get("cx")), number(attrs.get("cy")), number(attrs.get("r"))
        if cx is None or cy is None or radius is None or not 4.0 <= radius <= 6.0:
            continue
        hosts = [s for s in segments if s.contains(cx, cy)]
        if not hosts:
            continue
        host = min(hosts, key=lambda s: s.area)
        overflow = {"left": host.x - (cx - radius), "top": host.y - (cy - radius),
                    "right": (cx + radius) - host.right, "bottom": (cy + radius) - host.bottom}
        breached = {side: over for side, over in overflow.items() if over > MARKER_EPSILON}
        if breached:
            detail = " / ".join("%.1f %s" % (over, side) for side, over in breached.items())
            findings.append(
                "%s:%d: information marker overflows its %gx%g segment %s × %s by %s — "
                "drop the marker and identify the segment in the legend"
                % (name, element.line, host.w, host.h, host.column, host.series, detail)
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
            "%s: presents as a marimekko but could not be parsed as HTML (%s) — "
            "refusing to report OK on a file this checker could not read"
            % (path.name, doc.error)
        )
        return findings
    if (not declares_segment_rect(doc) and doc.segment_carriers == 0
            and raw_declares_segment(raw)):
        findings.append(
            "%s: declares data-segment but no complete <rect> could be parsed — "
            "the declaration sits inside markup the browser tokenizes differently "
            "from how it reads (an unbalanced quote swallows every attribute after "
            "it); fix the markup. Refusing to report OK on a file this checker "
            "could not read" % path.name
        )
        return findings
    segments = parse_segments(doc, findings, path.name)
    columns = group_columns(segments, findings, path.name)
    if len(columns) < 2:
        findings.append(
            "%s: presents as a marimekko but declares %d verifiable column(s) — every "
            "segment needs a <rect> with data-column, data-segment, data-amount and "
            "x/y/width/height. Refusing to report OK on a file this checker could not read"
            % (path.name, len(columns))
        )
        return findings

    check_transforms(doc, segments, findings, path.name)
    if check_plot(columns, findings, path.name):
        check_tiling(columns, findings, path.name)
        check_shares(columns, findings, path.name)
    check_series_order(columns, findings, path.name)
    check_accent(segments, findings, path.name)
    check_labels(doc, columns, findings, path.name)
    check_markers(doc, segments, findings, path.name)
    return findings

def check(path: Path) -> list:
    raw = path.read_text(encoding="utf-8")
    if not looks_like_marimekko(path, raw):
        return []
    return check_source(path, raw)

def targets(args: argparse.Namespace) -> list:
    if args.all:
        return sorted(ASSET_DIR.glob("example-*.html"))
    return [Path(p) for p in args.paths]

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify marimekko columns and segments against the amounts they declare."
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument(
        "--all", action="store_true",
        help="check every shipped example that presents as a marimekko",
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
        if not looks_like_marimekko(path, raw):
            skipped += 1
            continue
        findings.extend(check_source(path, raw))
        checked += 1

    for finding in findings:
        print(finding)
    tail = " (%d file(s) skipped as out of scope)" % skipped if skipped else ""
    if findings:
        print("\n%d marimekko finding(s) across %d file(s).%s"
              % (len(findings), checked, tail))
        return 1
    if not checked:
        print("OK marimekko: no marimekko found to check%s" % tail)
        return 0
    print("OK marimekko: %d file(s), width is category share, height is within-column "
          "share, area is joint share, one series order, one accent, no transforms on "
          "verified geometry, and every label, caption and key bound to what it names%s"
          % (checked, tail))
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
