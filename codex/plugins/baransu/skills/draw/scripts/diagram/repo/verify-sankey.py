#!/usr/bin/env python3
from __future__ import annotations

import argparse
import html
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
ASSET_DIR = ROOT / "assets/diagram"

PATH_RE = re.compile(r"<path\b(?P<attrs>[^>]*)>", re.IGNORECASE)
STYLED_GEOMETRY_RE = re.compile(r"<(?P<tag>path|rect|svg|g)\b(?P<attrs>[^>]*)>", re.IGNORECASE)
STYLE_BLOCK_RE = re.compile(r"<style\b[^>]*>(?P<css>.*?)</style>", re.IGNORECASE | re.DOTALL)
ANY_ELEMENT_RE = re.compile(r"<(?P<tag>[a-z][\w:.-]*)\b(?P<attrs>[^>]*)>", re.IGNORECASE)
CONTAINER_RE = re.compile(r"<(?P<tag>svg|g)\b(?P<attrs>[^>]*)>", re.IGNORECASE)
INDIRECT_PAINT_PROPS = ("stroke-width", "fill", "fill-opacity", "opacity")
SVG_NUMBER = r"[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?"
NUMBER = SVG_NUMBER

HEX_COLOR_RE = re.compile(r"^#(?P<digits>[0-9a-f]+)$", re.IGNORECASE)
FUNC_COLOR_RE = re.compile(r"^(?P<name>[a-z-]+)\(\s*(?P<args>.*?)\s*\)$", re.IGNORECASE | re.DOTALL)
ALPHA_TOKEN_RE = re.compile(r"^(?P<number>" + SVG_NUMBER + r")(?P<pct>%?)$")
LENGTH_RE = re.compile(
    r"^(?P<number>" + SVG_NUMBER + r")\s*(?P<unit>[a-z%]*)$",
    re.IGNORECASE,
)
PX_PER_UNIT = {
    "": 1.0, "px": 1.0, "pt": 96 / 72, "pc": 16.0,
    "in": 96.0, "cm": 96 / 2.54, "mm": 96 / 25.4, "q": 96 / 101.6,
}
_VIEWPORT_AXES = ("vw", "vh", "vi", "vb", "vmin", "vmax")
CSS_LENGTH_UNITS = frozenset(
    ("", "%")
    + ("cm", "mm", "q", "in", "pc", "pt", "px")
    + ("em", "rem", "ex", "rex", "cap", "rcap",
       "ch", "rch", "ic", "ric", "lh", "rlh")
    + tuple(prefix + axis
            for prefix in ("", "s", "l", "d") for axis in _VIEWPORT_AXES)
    + tuple("cq" + axis[1:] for axis in _VIEWPORT_AXES)
)
NUMBER_RE = re.compile(SVG_NUMBER)
PATH_TOKEN_RE = re.compile(SVG_NUMBER + r"|[A-Za-z]")

def path_tokens(d: str) -> tuple[list, list]:
    commands, numbers = [], []
    for token in PATH_TOKEN_RE.findall(d):
        if token.isalpha():
            commands.append(token.upper())
        else:
            numbers.append(float(token))
    return commands, numbers
RIBBON_COMMANDS = ["M", "C", "L", "C", "Z"]
RIBBON_COORDS = 16
TEXT_RE = re.compile(r"<text\b(?P<attrs>[^>]*)>(?P<body>.*?)</text>", re.IGNORECASE | re.DOTALL)
OPEN_TAG_RE = re.compile(
    r"""<(?P<tag>[a-zA-Z][\w:.-]*)(?P<attrs>(?:"[^"]*"|'[^']*'|[^>"'])*)/?>"""
)
ATTRIBUTE_RE = re.compile(
    r"""(?P<name>[^\s=/>]+)\s*(?:=\s*(?P<value>"[^"]*"|'[^']*'|[^\s>]*))?"""
)
COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)

def attributes(raw: str) -> dict:
    found: dict = {}
    for m in ATTRIBUTE_RE.finditer(raw):
        name = m.group("name").lower()
        value = m.group("value") or ""
        if len(value) >= 2 and value[0] in ('"', "'") and value[-1] == value[0]:
            value = value[1:-1]
        if name not in found:
            found[name] = html.unescape(value)
    return found

def elements(source: str):
    blanked = COMMENT_RE.sub(lambda m: " " * len(m.group(0)), source)
    for m in OPEN_TAG_RE.finditer(blanked):
        yield m.group("tag").lower(), attributes(m.group("attrs")), m.start()

TAG_RE = re.compile(r"<[^>]+>")
VALUE_RE = re.compile(
    r"^(?P<num>[-+\u2212]?(?:\d[\d,]*(?:\.\d*)?|\.\d+)"
    r"(?:[eE][-+]?\d+)?)(?![\d,.eE])"
)

BAR_MIN_W, BAR_MAX_W = 5.0, 14.0
BAR_MIN_H = 2.0
BAND_TOP, BAND_BOTTOM = 30.0, 480.0
COLUMN_EPS = 1.5
EDGE_EPS = 2.0

RIBBON_WIDTH_TOL = 0.5
NODE_TOL = 0.75
COLUMN_TOL = 1.0
SCALE_TOL = 4.0
CONTROL_TOL = 0.5
NON_VOLUME_MAX_STROKE = 2.0

OPAQUE_CONSTRUCTS = (
    (re.compile(r"\btransform\s*=", re.IGNORECASE), "a transform"),
    (re.compile(r"\bclip-path\s*[=:]", re.IGNORECASE), "a clip path"),
    (re.compile(r"\bmask\s*=", re.IGNORECASE), "a mask"),
    (re.compile(r"\bdisplay\s*[:=]\s*[\"']?\s*none", re.IGNORECASE), "a hidden element"),
    (re.compile(r"\bvisibility\s*[:=]\s*[\"']?\s*(?:hidden|collapse)", re.IGNORECASE),
     "a hidden element"),
)
if chr(8) in Path(__file__).read_text(encoding="utf-8"):
    raise SystemExit(
        "verify-sankey.py contains a literal backspace: a \\b was written "
        "through a shell that ate an escape level, and every pattern using one "
        "has silently stopped matching. Rebuild the pattern with chr(92)."
    )

def line_of(source: str, offset: int) -> int:
    return source.count("\n", 0, offset) + 1

def plain(body: str) -> str:
    return html.unescape(TAG_RE.sub("", body)).strip()

class Bar:
    __slots__ = ("x", "y", "w", "h", "offset", "value", "label", "values", "inflow", "outflow")

    def __init__(self, x: float, y: float, w: float, h: float, offset: int) -> None:
        self.x, self.y, self.w, self.h, self.offset = x, y, w, h, offset
        self.value: float | None = None
        self.label = ""
        self.values: list[tuple[float, str]] = []
        self.inflow = 0.0
        self.outflow = 0.0

    @property
    def bottom(self) -> float:
        return self.y + self.h

    @property
    def right(self) -> float:
        return self.x + self.w

class Ribbon:
    __slots__ = ("x0", "y0t", "y0b", "x1", "y1t", "y1b", "controls", "offset")

    def __init__(self, nums: list[float], offset: int) -> None:
        self.x0, self.y0t = nums[0], nums[1]
        self.x1, self.y1t = nums[6], nums[7]
        self.y1b = nums[9]
        self.y0b = nums[15]
        self.controls = (
            (nums[2], nums[3], nums[1]),
            (nums[4], nums[5], nums[7]),
            (nums[10], nums[11], nums[9]),
            (nums[12], nums[13], nums[15]),
        )
        self.offset = offset

    @property
    def source_h(self) -> float:
        return self.y0b - self.y0t

    @property
    def target_h(self) -> float:
        return self.y1b - self.y1t

    @property
    def midline(self) -> float:
        return (self.x0 + self.x1) / 2

def length_px(raw: str | None) -> tuple[float | None, str | None]:
    parsed = LENGTH_RE.match((raw or "").strip())
    if not parsed:
        return None, f"{raw!r} is not a length this checker can read"
    unit = parsed.group("unit").lower()
    if unit not in PX_PER_UNIT:
        return None, (
            f"{raw!r} carries {unit!r}, which resolves against a font or viewport "
            f"this checker never sees"
        )
    return float(parsed.group("number")) * PX_PER_UNIT[unit], None

def stroke_width_px(attrs: dict) -> tuple[float | None, str | None]:
    raw = attrs.get("stroke-width")
    if raw is None:
        return 1.0, None
    width, why = length_px(raw)
    return width, (f"stroke-width={why}" if why else None)

def fill_alpha(value: str) -> tuple[float | None, str | None]:
    colour = value.strip().lower()
    if not colour:
        return None, None
    if colour in {"none", "transparent"}:
        return 0.0, None

    hexed = HEX_COLOR_RE.match(colour)
    if hexed:
        digits = hexed.group("digits")
        if len(digits) in {3, 6}:
            return None, None
        if len(digits) == 4:
            return int(digits[3] * 2, 16) / 255, None
        if len(digits) == 8:
            return int(digits[6:], 16) / 255, None
        return None, f"{value!r} is not a 3, 4, 6 or 8 digit hex colour"

    func = FUNC_COLOR_RE.match(colour)
    if not func:
        return None, None

    args = func.group("args")
    token = None
    if "/" in args:
        token = args.split("/", 1)[1].strip()
    else:
        parts = [a.strip() for a in args.split(",")]
        if len(parts) == 4:
            token = parts[3]
        elif len(parts) != 1 and len(parts) != 3:
            return None, f"{value!r} has {len(parts)} components"
    if token is None:
        return None, None

    alpha, why = alpha_value(token)
    if why:
        return None, f"{value!r} has an alpha this checker cannot read"
    return alpha, None

def alpha_value(raw: str) -> tuple[float | None, str | None]:
    parsed = ALPHA_TOKEN_RE.match(raw.strip())
    if not parsed:
        return None, f"{raw!r} is not a number this checker can read"
    alpha = float(parsed.group("number"))
    if parsed.group("pct"):
        alpha /= 100
    return max(0.0, min(1.0, alpha)), None

def paints_a_fill(attrs: dict) -> tuple[bool | None, str | None]:
    alpha, why = fill_alpha(attrs.get("fill", ""))
    if why:
        return None, why
    if alpha == 0:
        return False, None

    raw = attrs.get("fill-opacity", "").strip()
    if raw:
        opacity, why = alpha_value(raw)
        if why:
            return None, f"fill-opacity={raw!r} is not a number"
        if opacity == 0:
            return False, None
    return True, None

def is_dashed(value: str) -> bool:
    tokens = [t for t in re.split(r"[,\s]+", value.strip()) if t]
    if not tokens:
        return False
    lengths = []
    for token in tokens:
        parsed = LENGTH_RE.match(token)
        if not parsed:
            return False
        if parsed.group("unit").lower() not in CSS_LENGTH_UNITS:
            return False
        length = float(parsed.group("number"))
        if length < 0:
            return False
        lengths.append(length)
    if len(lengths) % 2:
        lengths = lengths * 2
    dashes, gaps = lengths[0::2], lengths[1::2]
    return any(d > 0 for d in dashes) and any(g > 0 for g in gaps)

def is_non_volume_path(attrs: dict) -> bool:
    if attrs.get("fill", "").strip().lower() != "none":
        return False
    if not is_dashed(attrs.get("stroke-dasharray", "")):
        return False
    width, _ = stroke_width_px(attrs)
    return width is not None and width <= NON_VOLUME_MAX_STROKE

def contained(top: float, bottom: float, bar: Bar) -> bool:
    return bar.y - EDGE_EPS <= top and bottom <= bar.bottom + EDGE_EPS

def parse_bars(source: str) -> list[Bar]:
    bars: list[Bar] = []
    for tag, attrs, offset in elements(source):
        if tag != "rect":
            continue
        painted, _why = paints_a_fill(attrs)
        if painted is False:
            continue
        box = [length_px(attrs.get(k))[0] for k in ("x", "y", "width", "height")]
        if any(v is None for v in box):
            continue
        x, y, w, h = box
        if not (BAR_MIN_W <= w <= BAR_MAX_W) or h < BAR_MIN_H:
            continue
        if y < BAND_TOP or y + h > BAND_BOTTOM:
            continue
        bars.append(Bar(x, y, w, h, offset))
    return bars

def parse_ribbons(source: str, findings: list[str], name: str) -> list[Ribbon]:
    ribbons: list[Ribbon] = []
    for m in PATH_RE.finditer(source):
        attrs = attributes(m.group("attrs"))
        d = attrs.get("d", "")
        commands, nums = path_tokens(d)
        if commands == RIBBON_COMMANDS and len(nums) == RIBBON_COORDS:
            paints, why = paints_a_fill(attrs)
            if why:
                findings.append(
                    f"{name}:{line_of(source, m.start())}: ribbon {why} — this checker "
                    f"cannot tell whether it renders, and an invisible ribbon still "
                    f"counts in every conservation sum"
                )
                continue
            if not paints:
                findings.append(
                    f"{name}:{line_of(source, m.start())}: ribbon paints no fill "
                    f"(fill={attrs.get('fill', '(absent)')!r}) — it would still be "
                    f"counted in every conservation sum while rendering nothing, so the "
                    f"arithmetic balances over a gap the reader can see. A ribbon "
                    f"carries its volume in its fill"
                )
                continue
            ribbons.append(Ribbon(nums, m.start()))
            continue
        if is_non_volume_path(attrs):
            continue
        findings.append(
            f"{name}:{line_of(source, m.start())}: <path> is neither a readable ribbon "
            f"(expected M/C/L/C/Z with {RIBBON_COORDS} coordinates; found "
            f"{'/'.join(commands) or 'none'} with {len(nums)}) nor an unfilled path — "
            f"this checker cannot confirm its width is conserved, so it must not ship "
            f"unexamined. A non-volume relationship takes fill=\"none\""
        )
    return ribbons

def attach_values(source: str, bars: list[Bar], findings: list[str], name: str) -> None:
    for m in TEXT_RE.finditer(source):
        attrs = attributes(m.group("attrs"))
        x, why_x = length_px(attrs.get("x"))
        y, why_y = length_px(attrs.get("y"))
        if why_x or why_y or x is None or y is None:
            continue
        body = plain(m.group("body"))
        hit = VALUE_RE.match(body)
        if not hit:
            continue
        anchor = attrs.get("text-anchor", "start")
        if anchor == "end":
            candidates = [
                bar for bar in bars
                if bar.x - 60 <= x <= bar.x - 2 and bar.y - 4 <= y <= bar.bottom + 20
            ]
        elif anchor == "middle":
            candidates = [
                bar for bar in bars
                if abs(x - (bar.x + bar.w / 2)) <= 8 and bar.y - 40 <= y <= bar.y - 2
            ]
        else:
            candidates = [
                bar for bar in bars
                if bar.right + 2 <= x <= bar.right + 60 and bar.y - 4 <= y <= bar.bottom + 20
            ]
        if not candidates:
            continue
        if len(candidates) > 1:
            findings.append(
                f"{name}:{line_of(source, m.start())}: the value line {body!r} sits "
                f"where it could label {len(candidates)} different node bars — a "
                f"reader has the same ambiguity, so the label must move until it "
                f"belongs to exactly one node"
            )
            continue
        host = candidates[0]
        value = float(hit.group("num").replace(",", "").replace("\u2212", "-"))
        if not math.isfinite(value) or value <= 0:
            findings.append(
                f"{name}:{line_of(source, m.start())}: the node quantity {body!r} "
                "must be finite and positive for its drawn height"
            )
            continue
        host.values.append((value, body))
        if host.value is None:
            host.value = host.values[0][0]
            host.label = body

ALLOWED_TAGS = frozenset((
    "html", "head", "meta", "title", "link", "style", "body",
    "div", "h1", "h3", "p", "span",
    "svg", "g", "desc", "defs", "pattern", "circle", "rect", "path", "line", "text",
))
SVG_TAGS = frozenset((
    "svg", "g", "desc", "title", "defs", "pattern", "circle", "rect", "path",
    "line", "text",
))
ALLOWED_ATTRS = frozenset((
    "aria-labelledby", "charset", "class", "content", "cx", "cy", "d", "fill",
    "font-family", "font-size", "font-style", "font-weight", "height", "href", "id", "lang",
    "letter-spacing", "name", "opacity", "patternunits", "r", "rel", "role",
    "rx", "stroke", "stroke-width", "text-anchor", "viewbox", "width",
    "x", "x1", "x2", "xmlns", "y", "y1", "y2",
    "fill-opacity", "stroke-dasharray", "stroke-opacity", "stroke-linecap",
    "style", "transform", "clip-path", "mask", "visibility",
))
SVG_SELECTOR_TOKENS = frozenset(
    set(SVG_TAGS) | {"g", "tspan", "use", "image", "polygon", "polyline", "ellipse"}
)
SAFE_ON_SVG_PROPS = frozenset((
    "box-sizing", "margin", "padding", "width", "min-width", "max-width", "display",
))
SELECTOR_TOKEN_RE = re.compile(r"[a-z][\w-]*", re.IGNORECASE)
RULE_RE = re.compile(r"(?P<selector>[^{}]+)\{(?P<body>[^{}]*)\}")
CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.DOTALL)
DEFS_BLOCK_RE = re.compile(r"<defs\b[^>]*>(?P<body>.*?)</defs>", re.IGNORECASE | re.DOTALL)
GEOMETRIC_ATTRS = ("x", "y", "width", "height", "x1", "y1", "x2", "y2", "cx", "cy", "r")
LEGEND_SWATCH = (16.0, 8.0)

def certify_readable(name: str, source: str) -> list[str]:
    findings: list[str] = []

    def refuse(offset: int, why: str) -> None:
        findings.append(f"{name}:{line_of(source, offset)}: {why}")

    svg_roots = 0
    for tag, attrs, offset in elements(source):
        if tag not in ALLOWED_TAGS:
            refuse(offset, f"uses <{tag}>, which this checker does not read. An element "
                           f"it cannot read may paint, hide, clone or move a ribbon while "
                           f"every coordinate here stays correct, so refusing is the "
                           f"honest answer — teach it what <{tag}> does before allowing it")
            continue
        for attribute in sorted(attrs):
            if attribute not in ALLOWED_ATTRS:
                refuse(offset, f"<{tag}> carries {attribute!r}, which this checker does "
                               f"not read. Conditional processing, filters, clones and "
                               f"paint servers all arrive as an attribute and all change "
                               f"what renders without changing a number here")
        if tag in SVG_TAGS and ("style" in attrs or "class" in attrs):
            carried = " and ".join(k for k in ("style", "class") if k in attrs)
            refuse(offset, f"<{tag}> carries {carried}, which can set a paint property "
                           f"from outside the attributes this checker reads — and on a "
                           f"container it reaches every ribbon below it. A fill decides "
                           f"whether a shape renders at all, and stroke width is apparent "
                           f"volume: under stroke-width:30 a ribbon draws 30px wider than "
                           f"the fill it is measured by. Paint belongs in attributes on "
                           f"the element it paints, so what renders is what is measured")
        if tag == "svg":
            svg_roots += 1
            if svg_roots > 1:
                refuse(offset, "nests a second <svg>, which establishes a viewport of its "
                               "own — a transform written without the word, rescaling "
                               "every ribbon under it while the coordinates stay as "
                               "authored")
        full_bleed_size = (attrs.get("width", "").strip() == "100%"
                           and attrs.get("height", "").strip() == "100%")
        for geometric in GEOMETRIC_ATTRS:
            raw_value = attrs.get(geometric)
            if raw_value is None:
                continue
            if full_bleed_size and geometric in ("width", "height"):
                continue
            _value, why_geom = length_px(raw_value)
            if why_geom:
                refuse(offset, f"<{tag}> has {geometric}={raw_value!r}, which this checker "
                               f"cannot resolve: {why_geom}. Every check below is "
                               f"arithmetic on these numbers")

        if tag in SVG_TAGS:
            _painted, why_paint = paints_a_fill(attrs)
            if why_paint:
                refuse(offset, f"<{tag}> has a paint this checker cannot read: {why_paint}")

        full_bleed = (attrs.get("width", "").strip() == "100%"
                      and attrs.get("height", "").strip() == "100%")
        for paint in (() if full_bleed else ("fill", "stroke")):
            if attrs.get(paint, "").strip().lower().startswith("url("):
                refuse(offset, f"<{tag}> paints its {paint} from a paint server, which can "
                               f"resolve to a fully transparent gradient or to nothing at "
                               f"all. This checker cannot follow the reference, so it "
                               f"cannot say whether the shape reaches the page")
        if tag == "rect":
            raw_w = (attrs.get("width") or "").strip()
            raw_h = (attrs.get("height") or "").strip()
            if raw_w == "100%" and raw_h == "100%":
                continue
            width, why_w = length_px(raw_w)
            height, why_h = length_px(raw_h)
            y, why_y = length_px((attrs.get("y") or "0").strip() or "0")
            if why_w or why_h or why_y:
                refuse(offset, f"draws a <rect> whose size or position cannot be read: "
                               f"{why_w or why_h or why_y}. A bar height IS the volume it "
                               f"claims, so a value this checker has to guess at is a sum "
                               f"it cannot stand behind")
                continue
            if (width, height) == LEGEND_SWATCH and y is not None and y >= BAND_BOTTOM:
                continue
            if (width is not None and height is not None and y is not None
                    and BAR_MIN_W <= width <= BAR_MAX_W and height >= BAR_MIN_H
                    and BAND_TOP <= y and y + height <= BAND_BOTTOM):
                continue
            refuse(offset, f"draws a <rect> {raw_w or '?'}x{raw_h or '?'} at y={y:g}, "
                           f"which is neither a node bar, a legend swatch, nor the "
                           f"full-bleed paper — a bar lives inside the plot band and a "
                           f"swatch below it. A rect that is none of those is ink laid "
                           f"over the figure, and painted last it covers whatever was "
                           f"just measured")
        if tag == "line":
            width_px, why = stroke_width_px(attrs)
            if why or width_px is None:
                refuse(offset, f"<line> has {why}")
            elif width_px > NON_VOLUME_MAX_STROKE:
                refuse(offset, f"draws a <line> {width_px:g}px wide, which reads as a band "
                               f"of volume. A rule here is a hairline; volume is a ribbon")

    for block in DEFS_BLOCK_RE.finditer(source):
        for tag, _, offset in elements(block.group("body")):
            if tag in ("path", "rect", "line"):
                refuse(block.start("body") + offset,
                       f"puts a <{tag}> inside <defs>, where it defines a shape rather "
                       f"than drawing one. Every check below would still count it, so "
                       f"the figure would balance over geometry no reader can see")

    for block in STYLE_BLOCK_RE.finditer(source):
        body = CSS_COMMENT_RE.sub(" ", block.group("css"))
        for rule in RULE_RE.finditer(body):
            selector = rule.group("selector").strip()
            tokens = {t.lower() for t in SELECTOR_TOKEN_RE.findall(selector)}
            if not (tokens & SVG_SELECTOR_TOKENS or "*" in selector):
                continue
            for declaration in rule.group("body").split(";"):
                if ":" not in declaration:
                    continue
                prop = declaration.split(":", 1)[0].strip().lower()
                if prop and prop not in SAFE_ON_SVG_PROPS:
                    refuse(block.start(),
                           f"a stylesheet rule for {selector!r} sets {prop!r}. A rule that "
                           f"reaches the figure may set only "
                           f"{', '.join(sorted(SAFE_ON_SVG_PROPS))} — anything else "
                           f"repaints, resizes, moves or hides geometry from a place no "
                           f"attribute records")
    return findings

def check(path: Path) -> list[str]:
    source = path.read_text(encoding="utf-8")
    name = path.name
    findings: list[str] = []

    for pattern, what in OPAQUE_CONSTRUCTS:
        hit = pattern.search(source)
        if hit:
            findings.append(
                f"{name}:{line_of(source, hit.start())}: uses {what}, which changes "
                f"what renders without changing the coordinates this checker reads — "
                f"every check below could pass on a figure that draws something else. "
                f"Lay sankey geometry out in absolute coordinates instead"
            )
    for m in ANY_ELEMENT_RE.finditer(source):
        raw = attributes(m.group("attrs")).get("opacity")
        if raw is None:
            continue
        opacity, why = alpha_value(raw)
        if why:
            findings.append(
                f"{name}:{line_of(source, m.start())}: <{m.group('tag').lower()}> has "
                f"opacity={raw!r}, which is not a number this checker can read"
            )
        elif opacity == 0:
            findings.append(
                f"{name}:{line_of(source, m.start())}: <{m.group('tag').lower()}> is "
                f"fully transparent (opacity={raw!r}), so it renders as nothing while "
                f"every coordinate this checker reads stays correct — an invisible "
                f"ribbon still balances, and an invisible node bar still measures"
            )
    findings.extend(certify_readable(name, source))
    if findings:
        return findings

    for block in STYLE_BLOCK_RE.finditer(source):
        for prop in INDIRECT_PAINT_PROPS:
            hit = re.search(rf"(?<![\w-]){re.escape(prop)}\s*:", block.group("css"), re.IGNORECASE)
            if hit:
                findings.append(
                    f"{name}:{line_of(source, block.start('css') + hit.start())}: a "
                    f"stylesheet rule sets {prop}, which reaches ribbons and node bars "
                    f"without appearing on them. Whether a shape renders, and how wide, "
                    f"has to be readable from the shape itself"
                )
    for m in CONTAINER_RE.finditer(source):
        attrs = attributes(m.group("attrs"))
        for prop in INDIRECT_PAINT_PROPS:
            if prop in attrs:
                findings.append(
                    f"{name}:{line_of(source, m.start())}: <{m.group('tag').lower()}> sets "
                    f"{prop}={attrs[prop]!r}, which every descendant inherits — including "
                    f"ribbons this checker measures by their fill. A ribbon with no fill "
                    f"of its own would render whatever this says. Set it per element"
                )
    for m in STYLED_GEOMETRY_RE.finditer(source):
        attrs = attributes(m.group("attrs"))
        if "stroke-width" not in attrs:
            continue
        width, why = stroke_width_px(attrs)
        if why:
            findings.append(
                f"{name}:{line_of(source, m.start())}: <{m.group('tag').lower()}> {why} — "
                f"and an unread stroke width is an unknown amount of apparent volume"
            )
        elif width is not None and width > NON_VOLUME_MAX_STROKE:
            findings.append(
                f"{name}:{line_of(source, m.start())}: <{m.group('tag').lower()}> has "
                f"stroke-width={attrs['stroke-width']!r} = {width:g}px, which paints "
                f"outside the fill this checker measures — the shape renders wider than "
                f"the volume it is credited with. A separator is a hairline; keep it at "
                f"or under {NON_VOLUME_MAX_STROKE:g}px"
            )
    if findings:
        return findings

    bars = parse_bars(source)
    ribbons = parse_ribbons(source, findings, name)
    if bars or ribbons:
        if len(bars) < 3:
            findings.append(
                f"{name}: found {len(ribbons)} ribbon(s) but only {len(bars)} node bar(s) — "
                f"a node bar is a rect {BAR_MIN_W:g}-{BAR_MAX_W:g}px wide and at least "
                f"{BAR_MIN_H:g}px tall inside the plot band. Nothing here could be checked, "
                f"which is not the same as nothing being wrong"
            )
        if len(ribbons) < 2:
            findings.append(
                f"{name}: found {len(bars)} node bar(s) but only {len(ribbons)} readable "
                f"ribbon(s) — a sankey with no ribbons carries no flow, and every "
                f"conservation check below would pass on it vacuously"
            )
    if len(bars) < 3 or len(ribbons) < 2:
        return findings
    attach_values(source, bars, findings, name)

    for r in ribbons:
        for index, (cx, cy, expected_y) in enumerate(r.controls, 1):
            if abs(cx - r.midline) > CONTROL_TOL:
                findings.append(
                    f"{name}:{line_of(source, r.offset)}: ribbon control point "
                    f"{index} sits at x={cx:g} instead of the corridor midline "
                    f"{r.midline:g} — the arrival tangent degenerates and the "
                    f"ribbon meets its node bar at a slant"
                )
            if abs(cy - expected_y) > CONTROL_TOL:
                findings.append(
                    f"{name}:{line_of(source, r.offset)}: ribbon control point "
                    f"{index} sits at y={cy:g} but its edge ends at {expected_y:g} — "
                    f"an edge whose control leaves its own y bulges away from the "
                    f"width the ribbon claims to carry"
                )

    for r in ribbons:
        drift = abs(r.source_h - r.target_h)
        if drift > RIBBON_WIDTH_TOL:
            findings.append(
                f"{name}:{line_of(source, r.offset)}: ribbon leaves at "
                f"{r.source_h:.2f}px and arrives at {r.target_h:.2f}px — a "
                f"{drift:.2f}px change in width invents or destroys volume; "
                f"width must be constant along a ribbon"
            )

    for r in ribbons:
        ends = {"leaves": False, "arrives": False}
        for bar in bars:
            if abs(r.x0 - bar.right) <= EDGE_EPS and contained(r.y0t, r.y0b, bar):
                bar.outflow += r.source_h
                ends["leaves"] = True
            if abs(r.x1 - bar.x) <= EDGE_EPS and contained(r.y1t, r.y1b, bar):
                bar.inflow += r.target_h
                ends["arrives"] = True
        loose = [side for side, hit in ends.items() if not hit]
        if loose:
            findings.append(
                f"{name}:{line_of(source, r.offset)}: ribbon "
                f"({r.x0:g},{r.y0t:g}) → ({r.x1:g},{r.y1t:g}) {' and '.join(loose)} at no "
                f"node bar — a ribbon that touches nothing is counted in no node's "
                f"balance, so it must not ship unattached"
            )

    for bar in bars:
        who = bar.label or f"{bar.w:g}x{bar.h:g} at {bar.x:g},{bar.y:g}"
        if bar.inflow > 0 and bar.outflow > 0:
            gap = abs(bar.inflow - bar.outflow)
            if gap > NODE_TOL:
                findings.append(
                    f"{name}:{line_of(source, bar.offset)}: node {who!r} takes in "
                    f"{bar.inflow:.2f}px and puts out {bar.outflow:.2f}px — {gap:.2f}px "
                    f"is unaccounted for. Flow that leaves the story needs its own "
                    f"named node in the final column, not a quiet disappearance"
                )
        for side, total in (("inflow", bar.inflow), ("outflow", bar.outflow)):
            if total > 0 and abs(total - bar.h) > NODE_TOL:
                findings.append(
                    f"{name}:{line_of(source, bar.offset)}: node {who!r} is {bar.h:.2f}px "
                    f"tall but its {side} sums to {total:.2f}px — the bar must be exactly "
                    f"as tall as the flow through it"
                )

    columns: dict[float, float] = {}
    for bar in bars:
        key = next((k for k in columns if abs(k - bar.x) <= COLUMN_EPS), bar.x)
        columns[key] = columns.get(key, 0.0) + bar.h
    if len(columns) >= 2:
        totals = sorted(columns.items())
        reference = totals[0][1]
        for x, total in totals[1:]:
            if abs(total - reference) > COLUMN_TOL:
                findings.append(
                    f"{name}: the stage at x={x:g} carries {total:.2f}px against "
                    f"{reference:.2f}px at x={totals[0][0]:g} — every stage of a sankey "
                    f"shows the same whole, so a stage that drops volume has to say "
                    f"where it went"
                )

    for bar in bars:
        if len(bar.values) > 1:
            shown = " and ".join(repr(text) for _, text in bar.values[:3])
            findings.append(
                f"{name}:{line_of(source, bar.offset)}: node bar at {bar.x:g},{bar.y:g} "
                f"has more than one value printed beside it — {shown}. Only one can be "
                f"the height this bar draws, and a reader has no way to tell which. A "
                f"sublabel opens with an em dash so it is not read as a second value"
            )
    for bar in bars:
        if not bar.value:
            findings.append(
                f"{name}:{line_of(source, bar.offset)}: node bar at "
                f"{bar.x:g},{bar.y:g} has no readable value beside it — its drawn "
                f"height is then compared against nothing, and the fidelity check "
                f"below silently shrinks to the bars that do parse"
            )
    scaled = []
    for bar in bars:
        if not bar.value:
            continue
        scale = bar.h / bar.value
        if not math.isfinite(scale) or scale <= 0:
            findings.append(
                f"{name}:{line_of(source, bar.offset)}: node {bar.label!r} draws "
                f"{bar.h:.2f}px for {bar.value:g}, which produces a non-finite "
                f"or non-positive scale — the quantity scale must be finite and "
                f"positive before value fidelity can be checked"
            )
            continue
        scaled.append((bar, scale))
    if len(scaled) >= 3:
        reference = sorted(s for _, s in scaled)[len(scaled) // 2]
        for bar, scale in scaled:
            relative = (scale - reference) / reference * 100
            if not math.isfinite(relative):
                findings.append(
                    f"{name}:{line_of(source, bar.offset)}: node {bar.label!r} "
                    f"produces a non-finite relative scale — the quantity range "
                    f"cannot be compared on the figure's shared scale"
                )
                continue
            if abs(relative) > SCALE_TOL:
                findings.append(
                    f"{name}:{line_of(source, bar.offset)}: node {bar.label!r} draws "
                    f"{bar.h:.2f}px for {bar.value:g}, which is {relative:+.1f}% off the "
                    f"scale the rest of the figure uses. Width is the only encoding; "
                    f"resize the node"
                )
    return findings

def geometry(path: Path) -> list[str]:
    source = path.read_text(encoding="utf-8")
    shape = [
        f"bar {b.x:g} {b.y:g} {b.w:g} {b.h:g}"
        for b in sorted(parse_bars(source), key=lambda b: (b.x, b.y))
    ]
    ribbons = sorted(
        parse_ribbons(source, [], path.name),
        key=lambda r: (r.x0, r.y0t),
    )
    shape += [
        f"ribbon {r.x0:g} {r.y0t:g} {r.y0b:g} {r.x1:g} {r.y1t:g} {r.y1b:g}"
        for r in ribbons
    ]
    return shape

VARIANTS = ("example-sankey.html", "example-sankey-dark.html", "example-sankey-full.html")
REFERENCE_DOC = ROOT / "references/diagram/type-sankey.md"
SVG_BLOCK_RE = re.compile(r"```svg\n(?P<body>.*?)```", re.DOTALL)
ELEMENT_RE = re.compile(
    r"<(?P<tag>rect|text|path)\b(?P<rest>[^>]*?)(?:/>|>(?P<body>.*?)</(?P=tag)>)",
    re.DOTALL | re.IGNORECASE,
)
WHITESPACE_RE = re.compile(r"\s+")

def squashed(text: str) -> str:
    return WHITESPACE_RE.sub(" ", text).strip()

def check_reference_excerpt(findings: list[str]) -> None:
    if not REFERENCE_DOC.exists():
        findings.append(f"missing type reference: {REFERENCE_DOC.name}")
        return
    light = ASSET_DIR / VARIANTS[0]
    if not light.exists():
        return
    haystack = squashed(light.read_text(encoding="utf-8"))
    for block in SVG_BLOCK_RE.finditer(REFERENCE_DOC.read_text(encoding="utf-8")):
        for element in ELEMENT_RE.finditer(block.group("body")):
            needle = squashed(element.group(0))
            if needle not in haystack:
                findings.append(
                    f"{REFERENCE_DOC.name}: the element pattern shows "
                    f"{needle[:72]!r}, which is not in {VARIANTS[0]} — a sample "
                    f"nothing renders drifts the moment the layout moves, and it "
                    f"is what the next contributor will copy. Paste a real excerpt"
                )

def check_variants(paths: list[Path]) -> list[str]:
    if len(paths) < 2:
        return []
    findings: list[str] = []
    base = next((p for p in paths if p.name == VARIANTS[0]), paths[0])
    reference = geometry(base)
    for path in paths:
        if path == base:
            continue
        other = geometry(path)
        if other == reference:
            continue
        extra = [line for line in other if line not in reference]
        missing = [line for line in reference if line not in other]
        detail = (extra + missing)[:3]
        findings.append(
            f"{path.name}: geometry differs from {base.name} "
            f"({len(extra)} added, {len(missing)} missing; e.g. {'; '.join(detail)}) — "
            f"the variants are one figure in three skins, so only tokens may differ. "
            f"Regenerate them from a single model instead of editing each by hand"
        )
    return findings

def targets(args: argparse.Namespace) -> list[Path]:
    if args.all:
        return sorted(ASSET_DIR.glob("example-sankey*.html"))
    return [Path(p) for p in args.paths]

def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify sankey flow conservation, ribbon width and value fidelity."
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument("--all", action="store_true", help="check every shipped sankey example")
    args = parser.parse_args()
    if not args.all and not args.paths:
        parser.print_help()
        return 2

    paths = targets(args)
    if args.all:
        missing = [name for name in VARIANTS if not (ASSET_DIR / name).exists()]
        if missing:
            print(
                f"error: --all expects the three shipped variants in "
                f"{ASSET_DIR.relative_to(ROOT).as_posix()}; missing "
                f"{', '.join(missing)}",
                file=sys.stderr,
            )
            return 2
    elif not paths:
        parser.print_help()
        return 2

    findings: list[str] = []
    for path in paths:
        if not path.exists():
            print(f"error: {path} does not exist", file=sys.stderr)
            return 2
        findings.extend(check(path))
    if args.all:
        findings.extend(check_variants(paths))
        check_reference_excerpt(findings)

    for finding in findings:
        print(finding)
    if findings:
        print(f"\n{len(findings)} sankey finding(s) across {len(paths)} file(s).")
        return 1
    print(
        f"OK sankey: {len(paths)} file(s), flow conserved at every node, stages carry "
        f"equal totals, ribbons hold their width"
        + (", variants share one geometry" if args.all else "")
    )
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
