#!/usr/bin/env python3
from __future__ import annotations

from css_property_scan import escaped_property_findings

import argparse
import html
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
    r"|d|x1|y1|x2|y2|x|y"
    r"|offset(?:-(?:path|distance|position|anchor|rotate))?)"
    r"\s*:",
    re.IGNORECASE,
)
DECLARES_BINS_RE = re.compile(r"\bdata-bins\s*=", re.IGNORECASE)
HTML_COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)
NUM_RE = re.compile(r"[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?")
D_TOKEN_RE = re.compile(
    r"(?P<num>[-+]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][-+]?\d+)?)"
    r"|(?P<cmd>[A-Za-z])"
    r"|(?P<sep>[\s,]+)"
    r"|(?P<junk>[\s\S])"
)
RANGE_LABEL_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*[–-]\s*(\d+(?:\.\d+)?)\s*(\S.*)?$")

AMPLITUDE_TOLERANCE = 0.06
PITCH_TOLERANCE = 0.01
BIN_TOLERANCE = 0.01
RULE_TOLERANCE = 0.5
TICK_TOLERANCE = 0.5
SCALE_TOLERANCE = 0.5
LABEL_ROW_OFFSET = 3.5
MIN_RIDGES, MAX_RIDGES = 3, 12
MIN_BINS, MAX_BINS = 8, 40
FOCAL_WIDTH, PLAIN_WIDTH = 2.4, 1.2
ACCENTS = {"#bf4520", "#f08a59"}

GROUP_TAGS = ("g", "svg")
BODY_TAGS = ("text", "title", "desc", "style")
MARK_TAGS = ("path", "line")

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

class Ridge:
    __slots__ = ("name", "values", "points", "baseline", "stroke", "width", "line")

    def __init__(self, name, values, points, baseline, stroke, width, line):
        self.name = name
        self.values = values
        self.points = points
        self.baseline = baseline
        self.stroke = stroke
        self.width = width
        self.line = line

    @property
    def focal(self):
        return self.stroke in ACCENTS

def first_wins(attrs) -> dict:
    seen = {}
    for name, value in attrs:
        seen.setdefault(name, "" if value is None else value)
    return seen

class _Scanner(TokenizerComments, HTMLParser):
    def __init__(self, source: str):
        super().__init__(convert_charrefs=True)
        self.paths: list = []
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
        if tag == "path":
            self.paths.append(element)
            return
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

def declares_bins(source: str) -> bool:
    return DECLARES_BINS_RE.search(HTML_COMMENT_RE.sub("", source)) is not None

def number(value):
    if value is None:
        return None
    match = NUM_RE.fullmatch(value.strip())
    if not match:
        return None
    try:
        return float(match.group(0))
    except ValueError:
        return None

def plain(body: str) -> str:
    return body.strip()

def named_text(doc: _Scanner) -> str:
    return " ".join(plain(element.body).lower() for element in doc.named)

def median(values):
    ordered = sorted(values)
    middle = len(ordered) // 2
    if len(ordered) % 2:
        return ordered[middle]
    return (ordered[middle - 1] + ordered[middle]) / 2.0

def looks_like_ridgeline(path: Path, source: str) -> bool:
    if path.name.startswith("example-ridgeline"):
        return True
    if declares_bins(source):
        return True
    described = named_text(parse_document(source))
    return any(word in described for word in ("ridgeline", "ridge line", "joyplot"))

def parse_d(d: str):
    commands, numbers = [], []
    for match in D_TOKEN_RE.finditer(d):
        kind = match.lastgroup
        if kind == "num":
            try:
                numbers.append(float(match.group()))
            except ValueError:
                return None, None
        elif kind == "cmd":
            commands.append(match.group())
        elif kind == "junk":
            return None, None
    if len(numbers) % 2 != 0:
        return None, None
    points = list(zip(numbers[0::2], numbers[1::2]))
    return commands, points

def parse_ridges(doc: _Scanner, findings: list, name: str) -> list:
    ridges = []
    seen = set()
    for element in doc.paths:
        attrs = element.attrs
        line = element.line
        label = attrs.get("data-ridge")
        if label is None:
            if "data-bins" in attrs:
                findings.append(
                    "%s:%d: a <path> declares data-bins but no data-ridge — a "
                    "distribution outline must say whose distribution it draws, or "
                    "its labels cannot be bound to it"
                    % (name, line)
                )
            continue
        if label in seen:
            findings.append(
                "%s:%d: a second path declares data-ridge=%r — one ridge, one "
                "outline, or the reader has two shapes and no way to pick"
                % (name, line, label)
            )
            continue
        seen.add(label)
        bins_raw = attrs.get("data-bins")
        if bins_raw is None:
            findings.append(
                "%s:%d: ridge %r declares data-ridge but no data-bins — the declared "
                "bins are the basis every drawn vertex is verified against, so an "
                "outline without them cannot be checked"
                % (name, line, label)
            )
            continue
        values = [number(token) for token in bins_raw.split(",")]
        if not values or any(v is None for v in values):
            findings.append(
                "%s:%d: ridge %r has data-bins=%r, which is not a comma list of "
                "numbers" % (name, line, label, bins_raw)
            )
            continue
        if any(v < 0 for v in values):
            findings.append(
                "%s:%d: ridge %r declares a negative bin — a share of requests below "
                "zero is not a share, and it would draw below the baseline"
                % (name, line, label)
            )
            continue
        baseline = number(attrs.get("data-baseline"))
        if baseline is None:
            findings.append(
                "%s:%d: ridge %r has no data-baseline — the baseline is the zero of "
                "this ridge's amplitude, so an unstated one can be moved to give the "
                "ridge headroom and nothing here would notice"
                % (name, line, label)
            )
            continue
        commands, points = parse_d(attrs.get("d", ""))
        if commands is None or not points:
            findings.append(
                "%s:%d: ridge %r has a path this checker cannot read — cannot verify "
                "its outline" % (name, line, label)
            )
            continue
        if any(c.islower() and c != "z" for c in commands):
            findings.append(
                "%s:%d: ridge %r uses relative path commands (%s) — a relative "
                "coordinate renders against the previous point, so the numbers this "
                "checker reads are not where the outline lands. Write the path in "
                "absolute M/L/Z commands"
                % (name, line, label, "/".join(commands))
            )
            continue
        commands = ["Z" if c == "z" else c for c in commands]
        if set(commands) - {"M", "L", "Z"}:
            findings.append(
                "%s:%d: ridge %r draws %s — a ridgeline joins adjacent bins with "
                "straight segments and closes with Z. A spline through binned counts "
                "invents extrema the sample never had, and the source line states the "
                "drawing is unsmoothed"
                % (name, line, label, "/".join(commands))
            )
            continue
        if len(commands) != len(points) + 1:
            findings.append(
                "%s:%d: ridge %r writes %d path command(s) for %d point(s) — this "
                "contract needs one explicit command per vertex (implicit repetition "
                "after an L is legal SVG but leaves the checker pairing commands with "
                "the wrong coordinates). Write M, then one L per bin, then Z"
                % (name, line, label, len(commands), len(points))
            )
            continue
        expected = ["M"] + ["L"] * (len(points) - 1) + ["Z"]
        if commands != expected:
            findings.append(
                "%s:%d: ridge %r draws %s — the outline opens with one M, walks the "
                "bins with L, and closes with a single Z. A second subpath or a "
                "mid-path M lifts the pen inside one distribution"
                % (name, line, label, "/".join(commands))
            )
            continue
        if len(points) != len(values):
            findings.append(
                "%s:%d: ridge %r declares %d bins but draws %d points — every declared "
                "bin needs its vertex and every vertex its bin"
                % (name, line, label, len(values), len(points))
            )
            continue
        width = number(attrs.get("stroke-width"))
        ridges.append(Ridge(label, values, points, baseline,
                            (attrs.get("stroke") or "").strip().lower(),
                            width, line))
    return ridges

def check_transforms(doc: _Scanner, findings: list, name: str) -> None:

    def report(element, what, how):
        findings.append(
            "%s:%d: %s carries %s — this checker validates raw coordinates, so a "
            "transform moves the rendered mark away from the bin it was checked "
            "against. Bake the offset into the coordinates instead"
            % (name, element.line, what, how)
        )

    def check_element(element, what):
        how = transform_carrier(element.attrs)
        if how is None:
            how = element.ancestor
        if how is not None:
            report(element, what, how)

    for element in doc.paths + doc.lines:
        if "data-ridge" in element.attrs:
            check_element(element, "ridge %r" % element.attrs["data-ridge"])

    for element in doc.texts:
        if "data-ridge" in element.attrs or "data-tick" in element.attrs:
            check_element(element, "a bound label (%s)" % plain(element.body)[:20])

    for element in doc.styles:
        found = css_moves_mark(element.body)
        if found:
            findings.append(
                "%s:%d: a CSS `%s` declaration — this checker cannot tell "
                "which marks it applies to, and a transform on verified geometry "
                "invalidates every coordinate here"
                % (name, element.line + element.body.count("\n", 0, found.start("prop")),
                   found.group("prop").lower())
            )

def check_bins(ridges: list, findings: list, name: str) -> bool:
    reference = [round(x, 3) for x, _ in ridges[0].points]
    if sorted(set(reference)) != reference:
        findings.append(
            "%s:%d: ridge %r samples x=%s, which is not strictly increasing — bins "
            "are ordered, and an x visited twice or out of order redraws the scale"
            % (name, ridges[0].line, ridges[0].name,
               "/".join("%g" % x for x in reference[:6]) + "…")
        )
        return False
    shared = True
    for r in ridges[1:]:
        xs = [round(x, 3) for x, _ in r.points]
        if len(xs) != len(reference) or any(
            abs(a - b) > BIN_TOLERANCE for a, b in zip(xs, reference)
        ):
            findings.append(
                "%s:%d: ridge %r samples its own x positions — every ridge must share "
                "one x-scale or a peak at one x stops meaning one latency"
                % (name, r.line, r.name)
            )
            shared = False
    return shared

def check_baselines(ridges: list, doc: _Scanner, findings: list, name: str):
    ordered = sorted(ridges, key=lambda r: r.baseline)
    rows = [r.baseline for r in ordered]
    if len(set(rows)) != len(rows):
        findings.append(
            "%s: two ridges declare the same baseline — ridges are stacked, and two "
            "sharing a row is one ridge drawn over another" % name
        )
        return None
    pitch = (rows[-1] - rows[0]) / (len(rows) - 1)
    if pitch <= 0:
        findings.append(
            "%s: no downward baseline pitch could be derived — refusing to report OK "
            "on a stack this checker could not read" % name
        )
        return None
    for index, r in enumerate(ordered):
        expected = rows[0] + index * pitch
        if abs(r.baseline - expected) > PITCH_TOLERANCE:
            findings.append(
                "%s:%d: ridge %r sits on a baseline at y=%g, but a fixed pitch of %g "
                "puts row %d at y=%g — an unevenly pitched stack reads relative "
                "amplitude wrong, and a row nudged for headroom is the same lie as a "
                "private scale"
                % (name, r.line, r.name, r.baseline, pitch, index + 1, expected)
            )

    for r in ridges:
        for end, (_, y) in (("first", r.points[0]), ("last", r.points[-1])):
            if abs(y - r.baseline) > AMPLITUDE_TOLERANCE:
                findings.append(
                    "%s:%d: ridge %r starts or ends off its baseline (%s vertex at "
                    "y=%g, baseline y=%g) — the outline closes along the baseline, so "
                    "a distribution cut off mid-mass would be drawn as a cliff and "
                    "read as data"
                    % (name, r.line, r.name, end, y, r.baseline)
                )
        for _, y in r.points:
            if y - r.baseline > AMPLITUDE_TOLERANCE:
                findings.append(
                    "%s:%d: ridge %r draws a vertex at y=%g, below its own baseline "
                    "y=%g — a ridge rises from its baseline and never dips through it"
                    % (name, r.line, r.name, y, r.baseline)
                )
                break

    x_first = min(x for x, _ in ridges[0].points)
    x_last = max(x for x, _ in ridges[0].points)
    rules = {}
    for element in doc.lines:
        attrs = element.attrs
        if attrs.get("data-role") != "baseline":
            continue
        label = attrs.get("data-ridge")
        if label is None:
            findings.append(
                "%s:%d: a baseline rule declares no data-ridge — an unbound rule can "
                "be moved off the row it belongs to and nothing here would notice"
                % (name, element.line)
            )
            continue
        rules[label] = (attrs, element.offset, element.line)

    declared = {r.name: r for r in ridges}
    for label, (attrs, _offset, line) in sorted(rules.items(), key=lambda item: item[1][1]):
        if label not in declared:
            findings.append(
                "%s:%d: a baseline rule names ridge %r, which no path declares — a "
                "rule with no ridge reads as a row that is not there"
                % (name, line, label)
            )
            continue
        r = declared[label]
        y1, y2 = number(attrs.get("y1")), number(attrs.get("y2"))
        rx1, rx2 = number(attrs.get("x1")), number(attrs.get("x2"))
        if y1 is None or y2 is None or abs(y1 - y2) > RULE_TOLERANCE:
            findings.append(
                "%s:%d: the baseline rule for ridge %r is not horizontal — a sloped "
                "baseline makes every amplitude on that row a different number"
                % (name, line, label)
            )
            continue
        if abs(y1 - r.baseline) > RULE_TOLERANCE:
            findings.append(
                "%s:%d: the baseline rule for ridge %r is drawn at y=%g but the ridge "
                "declares its baseline at y=%g — the drawn zero and the measured zero "
                "must be one line" % (name, line, label, y1, r.baseline)
            )
        if rx1 is None or rx2 is None \
                or abs(min(rx1, rx2) - x_first) > RULE_TOLERANCE \
                or abs(max(rx1, rx2) - x_last) > RULE_TOLERANCE:
            findings.append(
                "%s:%d: the baseline rule for ridge %r does not span the bin run "
                "(x=%g to x=%g) — a short rule reads as a narrower support than the "
                "ridge was sampled over"
                % (name, line, label, x_first, x_last))

    for r in ridges:
        if r.name not in rules:
            findings.append(
                "%s:%d: ridge %r has no baseline rule (a <line> with data-ridge and "
                "data-role=\"baseline\") — the baseline is where a zero bin sits, and "
                "an undrawn one leaves the reader estimating the zero of every "
                "amplitude" % (name, r.line, r.name)
            )
    return pitch

def check_amplitude(ridges: list, findings: list, name: str) -> None:
    samples = []
    for r in ridges:
        own = [(r.baseline - y) / value
               for value, (_, y) in zip(r.values, r.points) if value > 0]
        if own:
            samples.append(median(own))
    if not samples:
        findings.append(
            "%s: every declared bin is zero — there is no amplitude to verify, and a "
            "figure of five flat lines is not a ridgeline. Refusing to report OK" % name
        )
        return
    amplitude = median(samples)
    if amplitude <= 0:
        findings.append(
            "%s: the figure's amplitude derives as %g — a ridge rises from its "
            "baseline, so amplitude is positive by construction. Refusing to report "
            "OK on a scale this checker could not read" % (name, amplitude)
        )
        return
    for r in ridges:
        for value, (x, y) in zip(r.values, r.points):
            expected = r.baseline - amplitude * value
            if abs(y - expected) > AMPLITUDE_TOLERANCE:
                findings.append(
                    "%s:%d: ridge %r draws its %g bin at x=%g, y=%g, but the figure's "
                    "one amplitude (%.4gpx per unit) puts it at y=%g — a ridge on its "
                    "own scale wears a silhouette it did not earn, which is the one "
                    "lie this type is built to tell"
                    % (name, r.line, r.name, value, x, y, amplitude, expected)
                )
                break

def check_overlap(ridges: list, pitch, findings: list, name: str) -> None:
    if pitch is None:
        return
    for r in ridges:
        intrusion = r.baseline - min(y for _, y in r.points)
        if intrusion >= 2 * pitch:
            findings.append(
                "%s:%d: ridge %r rises %gpx above its baseline, past the row two above "
                "it (pitch %gpx) — overlap is how a ridgeline reads as depth, but a "
                "peak reaching that far is occluded by the peaks it passes. Increase "
                "the pitch; never shrink one ridge's amplitude to fit"
                % (name, r.line, r.name, intrusion, pitch)
            )

def check_focus(ridges: list, findings: list, name: str) -> None:
    focal = [r for r in ridges if r.focal]
    if len(focal) != 1:
        findings.append(
            "%s: %d ridges carry the accent stroke — the accent marks exactly one "
            "editorially focal distribution, and spending it twice spends it entirely"
            % (name, len(focal))
        )
    for r in ridges:
        want = FOCAL_WIDTH if r.focal else PLAIN_WIDTH
        if r.width is None or abs(r.width - want) > 1e-9:
            findings.append(
                "%s:%d: ridge %r has stroke-width=%s but a %s ridge takes %g — weight "
                "is the focus cue that survives greyscale, so a mismatch between "
                "colour and weight sends the two cues to different ridges"
                % (name, r.line, r.name,
                   "%g" % r.width if r.width is not None else "?",
                   "focal" if r.focal else "non-focal", want)
            )

def check_ticks(ridges: list, doc: _Scanner, findings: list, name: str):
    bin_xs = [x for x, _ in ridges[0].points]
    seen = {}
    for element in doc.texts:
        attrs = element.attrs
        index = attrs.get("data-tick")
        if index is None:
            continue
        line = element.line
        body = plain(element.body)
        if not index.isdigit():
            findings.append(
                "%s:%d: a bin tick has data-tick=%r, which is not a tick index"
                % (name, line, index)
            )
            continue
        position = int(index)
        if position in seen:
            findings.append(
                "%s:%d: a second tick with data-tick=%r — one tick, one caption"
                % (name, line, index)
            )
            continue
        declared = number(attrs.get("data-bin"))
        if declared is None:
            findings.append(
                "%s:%d: the tick reading %r has no data-bin — its visible text is "
                "unbound, so it can be exchanged with another tick and nothing here "
                "would notice" % (name, line, body[:20])
            )
            continue
        printed = number(body)
        if printed is None or abs(printed - declared) > 1e-9:
            findings.append(
                "%s:%d: the tick at data-bin=%g prints %r — the visible caption and "
                "its binding must state one number"
                % (name, line, declared, body[:20])
            )
            continue
        x = number(attrs.get("x"))
        if x is None or not any(abs(x - bx) <= TICK_TOLERANCE for bx in bin_xs):
            findings.append(
                "%s:%d: the tick reading %r is drawn at x=%s, which is not a bin "
                "position — a tick off the bins labels a latency the figure never "
                "sampled" % (name, line, body[:20],
                             "%g" % x if x is not None else "?")
            )
            continue
        seen[position] = (x, declared, line)

    if len(seen) < 2:
        findings.append(
            "%s: %d readable bin tick(s) — a shared x-scale is only shared if it is "
            "printed, and two ticks are the minimum that fixes one" % (name, len(seen))
        )
        return None

    ordered = [seen[k] for k in sorted(seen)]
    (x0, v0, _), (xn, vn, _) = ordered[0], ordered[-1]
    if abs(xn - x0) < 1e-9:
        findings.append(
            "%s: two bin ticks share an x position — a scale needs two distinct "
            "points" % name
        )
        return None
    slope = (vn - v0) / (xn - x0)
    for x, value, line in ordered:
        if abs((v0 + slope * (x - x0)) - value) > SCALE_TOLERANCE:
            findings.append(
                "%s:%d: the tick at x=%g reads %g, off the straight line the other "
                "ticks set — a non-linear x-axis makes every printed range a "
                "different distance" % (name, line, x, value)
            )
            return None
    return lambda x: v0 + slope * (x - x0)

def check_labels(ridges: list, doc: _Scanner, findings: list, name: str, scale) -> None:
    bound = {}
    for element in doc.texts:
        attrs = element.attrs
        label = attrs.get("data-ridge")
        if label is None:
            continue
        role = attrs.get("data-role")
        key = (label, role)
        if key in bound:
            findings.append(
                "%s:%d: a second %s label for ridge %r — one label per binding, or a "
                "reader has two statements and no way to pick"
                % (name, element.line, role, label)
            )
            continue
        bound[key] = (plain(element.body), number(attrs.get("y")),
                      element.offset, element.line)

    declared = {r.name: r for r in ridges}
    for (label, role), (body, y, _offset, line) in sorted(bound.items(),
                                                          key=lambda item: item[1][2]):
        if label not in declared:
            findings.append(
                "%s:%d: a %s label names ridge %r, which no path declares — a label "
                "with no mark is not verifiable and reads as data"
                % (name, line, role, label)
            )
            continue
        if role not in ("name", "range"):
            findings.append(
                "%s:%d: a label for ridge %r has data-role=%r, which is neither "
                "'name' nor 'range'" % (name, line, label, role)
            )
            continue
        r = declared[label]
        if y is not None:
            own = abs(y - (r.baseline + LABEL_ROW_OFFSET))
            for other in ridges:
                if other.name == label:
                    continue
                if abs(y - (other.baseline + LABEL_ROW_OFFSET)) < own:
                    findings.append(
                        "%s:%d: the %s label for ridge %r is drawn at y=%g, nearer "
                        "%r's baseline than its own — a label on the wrong row renames "
                        "the distribution"
                        % (name, line, role, label, y, other.name)
                    )
                    break
        if role == "name":
            if body != label:
                findings.append(
                    "%s:%d: a name label bound to ridge %r reads %r — the visible name "
                    "and its binding must agree"
                    % (name, line, label, body)
                )
            continue

        match = RANGE_LABEL_RE.match(body)
        if not match:
            findings.append(
                "%s:%d: ridge %r prints its range as %r — a range label is two numbers "
                "on the x-axis scale, low to high, so the reader can place the mass "
                "without a gridline" % (name, line, label, body)
            )
            continue
        if scale is None:
            findings.append(
                "%s:%d: ridge %r prints the range %r, which this checker cannot verify "
                "because the figure's bin ticks did not read as one scale"
                % (name, line, label, body)
            )
            continue
        live = [i for i, v in enumerate(r.values) if v > 0]
        if not live:
            findings.append(
                "%s:%d: ridge %r prints a range but declares no nonzero bin — an "
                "empty distribution has no range"
                % (name, line, label)
            )
            continue
        want_low = scale(r.points[live[0]][0])
        want_high = scale(r.points[live[-1]][0])
        low, high = float(match.group(1)), float(match.group(2))
        if low > high:
            findings.append(
                "%s:%d: ridge %r prints the range %r low end first — %g is above %g"
                % (name, line, label, body, low, high)
            )
            continue
        if abs(low - want_low) > SCALE_TOLERANCE or abs(high - want_high) > SCALE_TOLERANCE:
            findings.append(
                "%s:%d: ridge %r prints the range %r but its nonzero bins run %g to %g "
                "on the figure's own tick scale — a stated range wider than the mass "
                "claims support the bins do not show, and a narrower one hides the "
                "tail this chart exists to make visible"
                % (name, line, label, body, want_low, want_high)
            )

    for r in ridges:
        for role in ("name", "range"):
            if (r.name, role) not in bound:
                findings.append(
                    "%s:%d: ridge %r prints no %s label — a ridgeline names each ridge "
                    "beside its baseline and states the span of its mass, or the "
                    "reader has a silhouette and no numbers"
                    % (name, r.line, r.name, role)
                )

def check_source(path: Path, raw: str) -> list:
    escaped = escaped_property_findings(raw)
    if escaped:
        return [f"{path.name}: {finding}" for finding in escaped]
    findings: list = []
    doc = parse_document(raw)
    if doc.error is not None:
        findings.append(
            "%s: presents as a ridgeline but could not be parsed as HTML (%s) — "
            "refusing to report OK on a file this checker could not read"
            % (path.name, doc.error)
        )
        return findings
    if declares_bins(raw) and not any("data-bins" in e.attrs for e in doc.paths):
        findings.append(
            "%s: declares data-bins but no complete <path> could be parsed — an "
            "unclosed attribute quote swallows the tag; fix the markup. Refusing "
            "to report OK on a file this checker could not read" % path.name
        )
        return findings
    ridges = parse_ridges(doc, findings, path.name)

    if len(ridges) < 2:
        findings.append(
            "%s: presents as a ridgeline but declares %d verifiable ridge(s) — every "
            "distribution needs data-ridge with data-bins and data-baseline. Refusing "
            "to report OK on a file this checker could not read"
            % (path.name, len(ridges))
        )
        return findings

    if len(ridges) > MAX_RIDGES:
        findings.append(
            "%s: %d ridges against a budget of %d — past that the stack is taller than "
            "a reader can hold one silhouette in mind across"
            % (path.name, len(ridges), MAX_RIDGES)
        )
    elif len(ridges) < MIN_RIDGES:
        findings.append(
            "%s: %d ridges against a budget of %d-%d — below %d there is no family of "
            "shapes to compare, and two distributions are a pair of small multiples"
            % (path.name, len(ridges), MIN_RIDGES, MAX_RIDGES, MIN_RIDGES)
        )
    bins = len(ridges[0].values)
    if not MIN_BINS <= bins <= MAX_BINS:
        findings.append(
            "%s: %d bins against a budget of %d-%d — below %d the outline is a "
            "histogram wearing a curve's clothes, and past %d the bins are narrower "
            "than the noise in them"
            % (path.name, bins, MIN_BINS, MAX_BINS, MIN_BINS, MAX_BINS)
        )

    check_transforms(doc, findings, path.name)
    shared = check_bins(ridges, findings, path.name)
    pitch = check_baselines(ridges, doc, findings, path.name)
    check_amplitude(ridges, findings, path.name)
    check_overlap(ridges, pitch, findings, path.name)
    check_focus(ridges, findings, path.name)
    scale = check_ticks(ridges, doc, findings, path.name) if shared else None
    check_labels(ridges, doc, findings, path.name, scale)
    return findings

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify ridgeline outlines against the bins they declare."
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument(
        "--all", action="store_true",
        help="check every shipped example that presents as a ridgeline",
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
        if not looks_like_ridgeline(path, raw):
            skipped += 1
            continue
        findings.extend(check_source(path, raw))
        checked += 1

    for finding in findings:
        print(finding)
    tail = " (%d file(s) skipped as out of scope)" % skipped if skipped else ""
    if findings:
        print("\n%d ridgeline finding(s) across %d file(s).%s"
              % (len(findings), checked, tail))
        return 1
    if not checked:
        print("OK ridgeline: no ridgeline found to check%s" % tail)
        return 0
    print("OK ridgeline: %d file(s), every vertex on one shared amplitude, baselines "
          "evenly pitched and drawn, straight segments only, and every printed name, "
          "range and tick bound to what it describes%s" % (checked, tail))
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
