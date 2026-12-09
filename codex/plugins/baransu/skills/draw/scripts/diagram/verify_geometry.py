#!/usr/bin/env python3
from __future__ import annotations

import argparse
import html
import math
import re
import sys
from pathlib import Path

DESCRIPTION = 'Verify no diagram label mask is clipped by a node painted after it.\n\nSKILL.md §6 keeps an arrow label 6-10px clear of its connector, and §5 fixes the\npaint order as background -> zones -> arrows -> labels -> nodes. Nothing keeps a\nlabel mask off a *node*, so a label whose mask lands partly inside a node\nrectangle that is painted later gets covered by the node fill: the text renders\nas a fragment sitting on the node border.\n\nPaint order is what makes this a defect rather than a stylistic choice:\n\n* A mask overlapping a zone container is fine - zones are painted before labels,\n  so the label stays on top. Zone eyebrows rely on this.\n* A mask overlapping a node declared *later* in the document is clipped by that\n  node. That is the failure this check reports.\n\nShape heuristics follow the shipped templates:\n\n* A node is a `<rect>` at least 60x40 - large enough for a title and sublabel.\n* A label mask is a `<rect>` 20-200 wide and 8-14 tall - the masking plate that\n  SKILL.md §6 prescribes (markup in references/primitives-core.md) for arrow\n  labels and zone eyebrows. The width cap covers the long mono plates shipped\n  in example-sequence-oauth.html (128px) and the wider plates CJK labels need\n  at the same glyph count.\n* A mask fully contained in a node is a badge chip (`EXT`, `EDGE`, `ORIG`) and\n  is legal.\n\nIt also checks connector routing (references/primitives-core.md rule 1). A\nconnector is a `<path>` or `<line>` that carries an arrow marker; a node, for\nthis check, is a stroked `<rect>` at least 60x40, so unstroked quadrant fills\nand chart bars stay out of it. Five shapes are reported:\n\n* A straight segment that is neither horizontal nor vertical. Loop write-back\n  spokes (`class="spoke"`) are the documented radial exception and skipped.\n* A horizontal or vertical segment lying on a node\'s border. It hides behind\n  the node fill, so the arrow appears to start at the corner.\n* A connector endpoint within 8px of a node corner, where the rounded corner\n  makes the port ambiguous.\n* Two connectors leaving (or two arriving at) the same edge of a node closer\n  than primitives-core.md rule 4 allows: 12px, or 8px on an edge shorter than\n  48px. A head-to-tail chain joint is allowed.\n* Two connectors drawn within 1px of each other along a continuous stretch\n  longer than 4px, straight or curved: the stacked trunk primitives-core.md\n  rule 3 forbids. Curves and arcs are flattened into short chords so their\n  shape is compared too. Forks and merges from one point count from that\n  point; only a head-to-tail joint is exempt near the joint.\n\nAn arrowed path whose data the checker cannot parse is reported too, so a\nconnector never passes because nothing read it.\n\nUsage, from the installed skill directory:\n    python3 scripts/diagram/verify_geometry.py path/to/diagram.html\n    python3 scripts/diagram/verify_geometry.py --all\n\nFrom a repository checkout, `python3 scripts/diagram/repo/verify-geometry.py` runs this file.\n'

ASSET_DIR = Path(__file__).resolve().parent.parent.parent / "assets" / "diagram"

NODE_MIN_W = 60.0
NODE_MIN_H = 40.0
MASK_MIN_W = 20.0
MASK_MAX_W = 200.0
MASK_MIN_H = 8.0
MASK_MAX_H = 14.0
MASK_CLEARANCE = 4.0
EPSILON = 0.5

class Rect:
    __slots__ = ("x", "y", "w", "h", "line", "offset", "name", "frame")

    def __init__(self, x, y, w, h, line, offset, name=None, frame=(0.0, 0.0)) -> None:
        self.x, self.y, self.w, self.h = x, y, w, h
        self.line, self.offset, self.name = line, offset, name
        self.frame = frame

    @property
    def right(self) -> float:
        return self.x + self.w

    @property
    def bottom(self) -> float:
        return self.y + self.h

    def __repr__(self) -> str:
        return f"({self.x:g},{self.y:g} {self.w:g}x{self.h:g})"

    def __str__(self) -> str:
        if self.name:
            return f"'{self.name}'"
        return f"the box at {self.x - self.frame[0]:g},{self.y - self.frame[1]:g} ({self.w:g}x{self.h:g})"

def parse_rects(source: str) -> list[Rect]:
    rects: list[Rect] = []
    for tag, attrs, start, frame in shapes(source):
        if tag != "rect" or frame is None:
            continue
        x, y, w, h = (number(attrs, key) for key in ("x", "y", "width", "height"))
        if None in (x, y, w, h):
            continue
        rects.append(Rect(x + frame[0], y + frame[1], w, h,
                          source.count("\n", 0, start) + 1, start, frame=frame))
    name_rects(rects, source)
    return rects

NAME_MAX = 40
TEXT_END_RE = re.compile(r"</text\s*>", re.IGNORECASE)

def texts(source: str) -> list[tuple[float, float, int, str]]:
    found = []
    for tag, attrs, start, frame in shapes(source):
        if tag != "text" or frame is None or source.startswith("</", start):
            continue
        x, y = number(attrs, "x"), number(attrs, "y")
        end = TEXT_END_RE.search(source, start)
        if x is None or y is None or end is None:
            continue
        inner = source[source.index(">", start) + 1 : end.start()]
        words = " ".join(html.unescape(re.sub(r"<[^>]*>", " ", inner)).split())
        if words:
            found.append((x + frame[0], y + frame[1], start, words))
    return found

def name_rects(rects: list[Rect], source: str) -> None:
    for x, y, offset, words in texts(source):
        owner = None
        for rect in rects:
            if rect.offset > offset:
                break
            if rect.x <= x <= rect.right and rect.y <= y <= rect.bottom:
                owner = rect
        if owner is not None and owner.name is None:
            owner.name = words if len(words) <= NAME_MAX else words[: NAME_MAX - 3] + "..."

def overlap(a: Rect, b: Rect) -> tuple[float, float]:
    return (
        min(a.right, b.right) - max(a.x, b.x),
        min(a.bottom, b.bottom) - max(a.y, b.y),
    )

def contained(inner: Rect, outer: Rect) -> bool:
    return (
        inner.x >= outer.x - EPSILON
        and inner.y >= outer.y - EPSILON
        and inner.right <= outer.right + EPSILON
        and inner.bottom <= outer.bottom + EPSILON
    )

TAG_RE = re.compile(
    r"<!--(?:-?>|[\s\S]*?--!?>)|<(?P<close>/?)(?P<tag>g|svg|defs|symbol|marker|pattern|clipPath|mask|rect|path|line|text)\b(?P<attrs>(?:\"[^\"]*\"|'[^']*'|[^'\">])*?)(?P<empty>/?)>",
    re.IGNORECASE,
)
ATTR_RE = re.compile(r'''([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|[^\s>]*))?''')
TRANSLATE_RE = re.compile(
    r"^\s*translate\(\s*([-+]?[\d.]+)(?:[\s,]+([-+]?[\d.]+))?\s*\)\s*$"
)
PATH_COMMAND_RE = re.compile(r"[\s,]*([MmLlHhVvQqCcSsTtAaZz])")
PATH_NUMBER_RE = re.compile(r"[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)")
PATH_FLAG_RE = re.compile(r"[\s,]*([01])")
PATH_END_RE = re.compile(r"[\s,]*$")
PATH_ARITY = {"M": 2, "L": 2, "H": 1, "V": 1, "Q": 4, "T": 2, "C": 6, "S": 4, "A": 7, "Z": 0}

AXIS_TOLERANCE = 0.5
BORDER_TOLERANCE = 1.0
BORDER_MIN_RUN = 4.0
PORT_TOLERANCE = 4.0
CORNER_CLEARANCE = 8.0
SHARED_PORT_MIN = 12.0
SMALL_PORT_MIN = 8.0
SMALL_EDGE = 48.0

def attribute(attrs: str, name: str) -> str | None:
    for match in ATTR_RE.finditer(attrs):
        if match.group(1) == name:
            return match.group(2) if match.group(2) is not None else match.group(3)
    return None

def number(attrs: str, name: str) -> float | None:
    value = attribute(attrs, name)
    try:
        return float(value) if value is not None else None
    except ValueError:
        return None

Segment = tuple[str, float, float, float, float]

CHORD_LENGTH = 2.0

def chord_count(points: list[tuple[float, float]]) -> int:

    length = sum(math.dist(a, b) for a, b in zip(points, points[1:]))
    return max(4, min(256, math.ceil(length / CHORD_LENGTH)))

def bezier(points: list[tuple[float, float]]) -> list[tuple[float, float]]:

    steps = chord_count(points)
    out = []
    for i in range(1, steps + 1):
        t = i / steps
        level = points
        while len(level) > 1:
            level = [
                (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
                for a, b in zip(level, level[1:])
            ]
        out.append(level[0])
    return out

def arc(
    start: tuple[float, float], rx: float, ry: float, rotation: float,
    large: float, sweep: float, end: tuple[float, float],
) -> list[tuple[float, float]]:

    (x1, y1), (x2, y2) = start, end
    rx, ry = abs(rx), abs(ry)
    if rx == 0 or ry == 0 or start == end:
        return [end]
    phi = math.radians(rotation)
    cos_p, sin_p = math.cos(phi), math.sin(phi)
    hx, hy = (x1 - x2) / 2, (y1 - y2) / 2
    x1p, y1p = cos_p * hx + sin_p * hy, -sin_p * hx + cos_p * hy
    scale = (x1p / rx) ** 2 + (y1p / ry) ** 2
    if scale > 1:
        rx, ry = rx * math.sqrt(scale), ry * math.sqrt(scale)
    denominator = (rx * y1p) ** 2 + (ry * x1p) ** 2
    numerator = (rx * ry) ** 2 - denominator
    root = math.sqrt(max(0.0, numerator / denominator)) if denominator else 0.0
    if large == sweep:
        root = -root
    cxp, cyp = root * rx * y1p / ry, -root * ry * x1p / rx
    cx = cos_p * cxp - sin_p * cyp + (x1 + x2) / 2
    cy = sin_p * cxp + cos_p * cyp + (y1 + y2) / 2
    ux, uy = (x1p - cxp) / rx, (y1p - cyp) / ry
    vx, vy = (-x1p - cxp) / rx, (-y1p - cyp) / ry
    theta = math.atan2(uy, ux)
    delta = math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
    if not sweep and delta > 0:
        delta -= 2 * math.pi
    elif sweep and delta < 0:
        delta += 2 * math.pi
    steps = max(4, min(256, math.ceil(abs(delta) * max(rx, ry) / CHORD_LENGTH)))
    out = []
    for i in range(1, steps + 1):
        angle = theta + delta * i / steps
        ex, ey = rx * math.cos(angle), ry * math.sin(angle)
        out.append((cos_p * ex - sin_p * ey + cx, sin_p * ex + cos_p * ey + cy))
    out[-1] = end
    return out

def path_segments(d: str) -> list[Segment] | None:

    segments: list[Segment] = []
    x = y = start_x = start_y = 0.0
    previous_control: tuple[str, float, float] | None = None
    command = ""
    pos = 0
    while not PATH_END_RE.match(d, pos):
        match = PATH_COMMAND_RE.match(d, pos)
        if match:
            command, pos = match.group(1), match.end()
            if command in "Zz":
                if (x, y) != (start_x, start_y):
                    segments.append(("line", x, y, start_x, start_y))
                x, y = start_x, start_y
                continue
        elif not command or command in "Zz":
            return None
        upper = command.upper()
        args: list[float] = []
        for slot in range(PATH_ARITY[upper]):
            pattern = PATH_FLAG_RE if upper == "A" and slot in (3, 4) else PATH_NUMBER_RE
            match = pattern.match(d, pos)
            if not match:
                return None
            args.append(float(match.group(1)))
            pos = match.end()
        relative = command.islower()
        ox, oy = (x, y) if relative else (0.0, 0.0)
        if upper == "H":
            nx, ny = args[0] + ox, y
        elif upper == "V":
            nx, ny = x, args[0] + oy
        else:
            nx, ny = args[-2] + ox, args[-1] + oy
        if upper == "M":
            x, y = start_x, start_y = nx, ny
            command = "l" if relative else "L"
            previous_control = None
            continue
        if upper in "LHV":
            segments.append(("line", x, y, nx, ny))
            previous_control = None
        else:
            pairs = [(args[i] + ox, args[i + 1] + oy) for i in range(0, len(args) - 1, 2)]
            if upper in "ST":
                family = "C" if upper == "S" else "Q"
                if previous_control and previous_control[0] == family:
                    reflected = (2 * x - previous_control[1], 2 * y - previous_control[2])
                else:
                    reflected = (x, y)
                pairs = [reflected] + pairs
            if upper == "A":
                points = arc((x, y), args[0], args[1], args[2], args[3], args[4], (nx, ny))
                previous_control = None
            else:
                points = bezier([(x, y)] + pairs)
                family = "C" if upper in "CS" else "Q"
                previous_control = (family, pairs[-2][0], pairs[-2][1])
            px, py = x, y
            for qx, qy in points:
                segments.append(("curve", px, py, qx, qy))
                px, py = qx, qy
        x, y = nx, ny
    return segments

Offset = tuple[float, float]
DEFINITION_TAGS = {"defs", "symbol", "marker", "pattern", "clippath", "mask"}

def translation(attrs: str) -> Offset | None:

    transform = attribute(attrs, "transform")
    if transform is None:
        return 0.0, 0.0
    match = TRANSLATE_RE.match(transform)
    if not match:
        return None
    return float(match.group(1)), float(match.group(2) or 0.0)

def shapes(source: str):

    stack: list[Offset | None] = []
    containers: list[str] = []
    for match in TAG_RE.finditer(source):
        if match.group("tag") is None:
            continue
        tag, attrs = match.group("tag").lower(), match.group("attrs")
        if tag in {"g", "svg"} or tag in DEFINITION_TAGS:
            if match.group("close"):
                if stack:
                    stack.pop()
                    containers.pop()
            elif not match.group("empty"):
                nested_svg = tag == "svg" and bool(stack)
                stack.append(None if nested_svg else translation(attrs))
                containers.append(tag)
            continue
        if any(container in DEFINITION_TAGS for container in containers):
            continue
        frame: Offset | None = (0.0, 0.0)
        for step in stack + [translation(attrs)]:
            if step is None or frame is None:
                frame = None
                break
            frame = (frame[0] + step[0], frame[1] + step[1])
        yield tag, attrs, match.start(), frame

def shifted(segments: list[Segment], frame: Offset) -> list[Segment]:
    dx, dy = frame
    return [(kind, x1 + dx, y1 + dy, x2 + dx, y2 + dy) for kind, x1, y1, x2, y2 in segments]

def connectors(source: str) -> list[tuple[int, str, list[Segment] | None, Offset]]:
    found: list[tuple[int, str, list[Segment] | None, Offset]] = []
    for tag, attrs, start, frame in shapes(source):
        if tag == "rect" or frame is None:
            continue
        if attribute(attrs, "marker-end") is None and attribute(attrs, "marker-start") is None:
            continue
        if "spoke" in (attribute(attrs, "class") or "").split():
            continue
        line = source.count("\n", 0, start) + 1
        if tag == "line":
            coords = [number(attrs, key) for key in ("x1", "y1", "x2", "y2")]
            if None in coords:
                continue
            x1, y1, x2, y2 = coords
            segments: list[Segment] | None = [("line", x1, y1, x2, y2)]
            label = f"<line {x1:g},{y1:g} -> {x2:g},{y2:g}>"
        else:
            d = attribute(attrs, "d") or ""
            segments = path_segments(d)
            label = f'<path d="{d if len(d) <= 48 else d[:45] + "..."}">'
        if segments is None:
            found.append((line, label, None, frame))
        elif segments:
            found.append((line, label, shifted(segments, frame), frame))
    return found

def stroked_nodes(source: str) -> list[Rect]:
    nodes: list[Rect] = []
    names = {rect.offset: rect.name for rect in parse_rects(source)}
    for tag, attrs, start, frame in shapes(source):
        if tag != "rect" or frame is None:
            continue
        x, y, w, h = (number(attrs, key) for key in ("x", "y", "width", "height"))
        if None in (x, y, w, h) or w < NODE_MIN_W or h < NODE_MIN_H:
            continue
        stroke = (attribute(attrs, "stroke") or "none").strip().lower()
        if stroke in {"none", "transparent"} or number(attrs, "stroke-width") == 0:
            continue
        line = source.count("\n", 0, start) + 1
        nodes.append(Rect(x + frame[0], y + frame[1], w, h, line, start, names.get(start), frame))
    return nodes

ENDPOINT_REACH = 12.0

def outside_distance(px: float, py: float, node: Rect) -> float:
    return math.hypot(max(node.x - px, 0.0, px - node.right), max(node.y - py, 0.0, py - node.bottom))

def end_node(px: float, py: float, nodes: list[Rect]) -> Rect | None:
    near = [n for n in nodes if outside_distance(px, py, n) <= ENDPOINT_REACH]
    inner = [n for n in near if not any(m is not n and contained(m, n) for m in near)]
    return min(inner, key=lambda n: (outside_distance(px, py, n), n.w * n.h)) if inner else None

def arrow_name(segments: list[Segment], nodes: list[Rect]) -> str:
    ends = []
    for px, py in ((segments[0][1], segments[0][2]), (segments[-1][3], segments[-1][4])):
        node = end_node(px, py, nodes)
        ends.append(str(node) if node is not None and node.name else f"{px:g},{py:g}")
    return f"the arrow from {ends[0]} to {ends[1]}"

def rides_border(segment: Segment, node: Rect) -> str | None:
    _, x1, y1, x2, y2 = segment
    if abs(y1 - y2) <= AXIS_TOLERANCE:
        low, high = sorted((x1, x2))
        shared = min(high, node.right) - max(low, node.x)
        for edge, name in ((node.y, "top"), (node.bottom, "bottom")):
            if abs(y1 - edge) <= BORDER_TOLERANCE and shared > BORDER_MIN_RUN:
                return name
    if abs(x1 - x2) <= AXIS_TOLERANCE:
        low, high = sorted((y1, y2))
        shared = min(high, node.bottom) - max(low, node.y)
        for edge, name in ((node.x, "left"), (node.right, "right")):
            if abs(x1 - edge) <= BORDER_TOLERANCE and shared > BORDER_MIN_RUN:
                return name
    return None

def attached(px: float, py: float, node: Rect) -> bool:

    outside_x = max(node.x - px, 0.0, px - node.right)
    outside_y = max(node.y - py, 0.0, py - node.bottom)
    inside = min(px - node.x, node.right - px, py - node.y, node.bottom - py)
    return max(outside_x, outside_y) <= PORT_TOLERANCE and inside <= PORT_TOLERANCE

def port_edge(px: float, py: float, node: Rect) -> tuple[str, float, float]:

    distances = {
        "top": abs(py - node.y),
        "bottom": abs(py - node.bottom),
        "left": abs(px - node.x),
        "right": abs(px - node.right),
    }
    side = min(distances, key=distances.__getitem__)
    if side in {"top", "bottom"}:
        return side, node.w, px
    return side, node.h, py

def near_corner(px: float, py: float, node: Rect) -> tuple[float, float] | None:
    if not attached(px, py, node):
        return None
    for cx in (node.x, node.right):
        for cy in (node.y, node.bottom):
            if max(abs(px - cx), abs(py - cy)) < CORNER_CLEARANCE:
                return cx, cy
    return None

BORDER_CLEARANCE = 12.0

def check_connectors(path: Path, source: str) -> list[str]:
    nodes = stroked_nodes(source)
    findings: list[str] = []
    ports: list[tuple[int, float, float, int, str, str, int, Offset]] = []
    parsed: list[tuple[int, str, list[Segment], Offset]] = []
    for ident, (line, label, segments, frame) in enumerate(connectors(source)):
        if segments is None:
            findings.append(
                f"{path.name}:{line}: connector {label} has path data the checker cannot parse"
                f" - write it with absolute M/L/H/V/Q/C/A commands"
            )
            continue
        name = arrow_name(segments, nodes)
        where = f"{path.name}:{line}: {name}"
        parsed.append((line, name, segments, frame))
        fx, fy = frame
        for kind, x1, y1, x2, y2 in segments:
            if kind == "line" and abs(x1 - x2) > AXIS_TOLERANCE and abs(y1 - y2) > AXIS_TOLERANCE:
                a, b, c, d = x1 - fx, y1 - fy, x2 - fx, y2 - fy
                findings.append(
                    f"{where} has a diagonal segment {a:g},{b:g} -> {c:g},{d:g}"
                    f" - make it a right-angle elbow: {elbow(x1, y1, x2, y2, nodes, frame)}"
                )
                break
        for segment in segments:
            if segment[0] != "line":
                continue
            hit = next(((node, side) for node in nodes if (side := rides_border(segment, node))), None)
            if hit:
                node, side = hit
                _, x1, y1, x2, y2 = segment
                axis, at = ("y", y1 - fy) if side in {"top", "bottom"} else ("x", x1 - fx)
                away = -BORDER_CLEARANCE if side in {"top", "left"} else BORDER_CLEARANCE
                findings.append(
                    f"{where} runs along the {side} edge of {node} (line {node.line}) at {axis}={at:g}"
                    f", where the box hides it - leave {node} at a right angle from that edge,"
                    f" or move this stretch {BORDER_CLEARANCE:g}px off the edge (to {axis}={at + away:g})"
                )
                break
        ends = ((segments[0][1], segments[0][2]), (segments[-1][3], segments[-1][4]))
        for px, py in ends:
            corner = next(((node, c) for node in nodes if (c := near_corner(px, py, node))), None)
            if corner:
                node, (cx, cy) = corner
                side, _, _ = port_edge(px, py, node)
                if side in {"top", "bottom"}:
                    gap = abs(px - cx)
                    tx, ty = cx + (SHARED_PORT_MIN if cx == node.x else -SHARED_PORT_MIN), py
                else:
                    gap = abs(py - cy)
                    tx, ty = px, cy + (SHARED_PORT_MIN if cy == node.y else -SHARED_PORT_MIN)
                findings.append(
                    f"{where} attaches at {px - fx:g},{py - fy:g}, only {gap:g}px from the {vertical(cy, node)}-"
                    f"{horizontal(cx, node)} corner of {node} (line {node.line}), where the rounded"
                    f" corner hides which side it uses - slide the port to {tx - fx:g},{ty - fy:g},"
                    f" {SHARED_PORT_MIN:g}px from the corner"
                )
                break
        for (px, py), role in zip(ends, ("start", "end")):
            for index, node in enumerate(nodes):
                if attached(px, py, node):
                    ports.append((index, px, py, line, name, role, ident, frame))
    findings.extend(shared_ports(path, nodes, ports))
    findings.extend(stacked_connectors(path, parsed))
    findings.extend(crossings(path, parsed, nodes))
    return findings

def holds(node: Rect, px: float, py: float) -> bool:
    return (node.x + CROSS_INSET < px < node.right - CROSS_INSET
            and node.y + CROSS_INSET < py < node.bottom - CROSS_INSET)

def leaves_sideways(px: float, py: float, nodes: list[Rect]) -> bool | None:
    node = end_node(px, py, nodes)
    return None if node is None else port_edge(px, py, node)[0] in {"left", "right"}

def elbow(x1: float, y1: float, x2: float, y2: float, nodes: list[Rect], frame: Offset) -> str:
    start, end = leaves_sideways(x1, y1, nodes), leaves_sideways(x2, y2, nodes)
    start = end if start is None else start
    end = start if end is None else end
    if start is None:
        start = end = True
    grid = lambda v: round(v / 4) * 4
    if start and end:
        bends = [grid((x1 + x2) / 2), grid(x1 + math.copysign(24, x2 - x1)), grid(x2 - math.copysign(24, x2 - x1))]
        routes = [[(mx, y1), (mx, y2), (x2, y2)] for mx in bends]
    elif not start and not end:
        bends = [grid((y1 + y2) / 2), grid(y1 + math.copysign(24, y2 - y1)), grid(y2 - math.copysign(24, y2 - y1))]
        routes = [[(x1, my), (x2, my), (x2, y2)] for my in bends]
    elif start:
        routes = [[(x2, y1), (x2, y2)]]
    else:
        routes = [[(x1, y2), (x2, y2)]]
    others = [n for n in nodes if not (holds(n, x1, y1) or holds(n, x2, y2))]
    blocker = None
    for points in routes:
        legs = [("line", ax, ay, bx, by) for (ax, ay), (bx, by) in zip([(x1, y1)] + points, points)]
        blocker = next((n for n in others if any(clip(leg, (n.x + CROSS_INSET, n.y + CROSS_INSET,
                        n.right - CROSS_INSET, n.bottom - CROSS_INSET)) for leg in legs)), None)
        if blocker is None:
            break
    fx, fy = frame
    route = "run to " + ", then to ".join(f"{x - fx:g},{y - fy:g}" for x, y in points)
    return route if blocker is None else f"{route} (this still passes {blocker}; route around it)"

def vertical(cy: float, node: Rect) -> str:
    return "top" if cy == node.y else "bottom"

def horizontal(cx: float, node: Rect) -> str:
    return "left" if cx == node.x else "right"

CROSS_INSET = 2.0

def clip(segment: Segment, box: tuple[float, float, float, float]) -> Segment | None:
    kind, x1, y1, x2, y2 = segment
    left, top, right, bottom = box
    dx, dy = x2 - x1, y2 - y1
    low, high = 0.0, 1.0
    for p, q in ((-dx, x1 - left), (dx, right - x1), (-dy, y1 - top), (dy, bottom - y1)):
        if p == 0:
            if q < 0:
                return None
            continue
        t = q / p
        if p < 0:
            low = max(low, t)
        else:
            high = min(high, t)
        if low > high:
            return None
    return kind, x1 + dx * low, y1 + dy * low, x1 + dx * high, y1 + dy * high

def samples(segments: list[Segment], box: tuple[float, float, float, float]) -> list[tuple[float, float]]:
    points = []
    for segment in segments:
        piece = clip(segment, box)
        if piece is None:
            continue
        _, x1, y1, x2, y2 = piece
        steps = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1)))
        points.extend((x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps) for i in range(steps + 1))
    return points

def crossings(
    path: Path, parsed: list[tuple[int, str, list[Segment], Offset]], nodes: list[Rect]
) -> list[str]:
    findings: list[str] = []
    for line, name, segments, (fx, fy) in parsed:
        left, top, right, bottom = bounds(segments, 0.0)
        ends = ((segments[0][1], segments[0][2]), (segments[-1][3], segments[-1][4]))
        for node in nodes:
            if right < node.x or left > node.right or bottom < node.y or top > node.bottom:
                continue
            if any(node is end_node(px, py, nodes) or holds(node, px, py) for px, py in ends):
                continue
            box = (node.x + CROSS_INSET, node.y + CROSS_INSET, node.right - CROSS_INSET, node.bottom - CROSS_INSET)
            inside = [
                (px, py) for px, py in samples(segments, box)
                if box[0] < px < box[2] and box[1] < py < box[3]
            ]
            if not inside:
                continue
            xs, ys = [p[0] for p in inside], [p[1] for p in inside]
            if max(xs) - min(xs) >= max(ys) - min(ys):
                at = sum(ys) / len(ys)
                span = f"from x={min(xs) - fx:.0f} to x={max(xs) - fx:.0f} at y={at - fy:.0f}"
                above, below = node.y - BORDER_CLEARANCE - fy, node.bottom + BORDER_CLEARANCE - fy
                detour = (f"above it at y={above:g}" if at - node.y <= node.bottom - at
                          else f"below it at y={below:g}")
            else:
                at = sum(xs) / len(xs)
                span = f"from y={min(ys) - fy:.0f} to y={max(ys) - fy:.0f} at x={at - fx:.0f}"
                before, after = node.x - BORDER_CLEARANCE - fx, node.right + BORDER_CLEARANCE - fx
                detour = (f"left of it at x={before:g}" if at - node.x <= node.right - at
                          else f"right of it at x={after:g}")
            findings.append(
                f"{path.name}:{line}: {name} runs through {node} (line {node.line}) {span},"
                f" so it reads as attached to {node} - route it {detour}, or move {node} out of its way"
            )
    return findings

NODE_GAP = 24.0
ZONE_PAD = 16.0

def overlaps(path: Path, nodes: list[Rect]) -> list[str]:
    findings: list[str] = []
    for i, a in enumerate(nodes):
        for b in nodes[i + 1 :]:
            dx, dy = overlap(a, b)
            if dx <= 1.0 or dy <= 1.0 or contained(a, b) or contained(b, a):
                continue
            small, big = sorted((a, b), key=lambda r: r.w * r.h)
            cx, cy = small.x + small.w / 2, small.y + small.h / 2
            if big.w * big.h >= 2 * small.w * small.h and big.x <= cx <= big.right and big.y <= cy <= big.bottom:
                out = {
                    "left": big.x - small.x, "right": small.right - big.right,
                    "top": big.y - small.y, "bottom": small.bottom - big.bottom,
                }
                side, by = max(out.items(), key=lambda item: item[1])
                move = {"left": "right", "right": "left", "top": "down", "bottom": "up"}[side]
                need = by + ZONE_PAD
                findings.append(
                    f"{path.name}:{small.line}: {small} sticks {by:g}px out of the {side} edge of"
                    f" {big} (line {big.line}), so it is unclear which group it belongs to - move"
                    f" {small} {move} {need:g}px, or grow {big} {need:g}px at its {side} edge,"
                    f" keeping {ZONE_PAD:g}px of padding"
                )
                continue
            moves = {
                "right": a.right + NODE_GAP - b.x, "left": b.right - (a.x - NODE_GAP),
                "down": a.bottom + NODE_GAP - b.y, "up": b.bottom - (a.y - NODE_GAP),
            }
            direction, by = min(moves.items(), key=lambda item: item[1])
            bx, by_ = b.x - b.frame[0], b.y - b.frame[1]
            to = {
                "right": f"x={bx + by:g}", "left": f"x={bx - by:g}",
                "down": f"y={by_ + by:g}", "up": f"y={by_ - by:g}",
            }[direction]
            findings.append(
                f"{path.name}:{b.line}: {a} (line {a.line}) and {b} overlap by {dx:g}x{dy:g}px"
                f" - move {b} {direction} {by:g}px (to {to}), which leaves a {NODE_GAP:g}px gap"
            )
    return findings

STACK_TOLERANCE = 1.0
SAMPLE_STEP = 1.0

def bounds(segments: list[Segment], pad: float) -> tuple[float, float, float, float]:
    xs = [v for _, x1, _, x2, _ in segments for v in (x1, x2)]
    ys = [v for _, _, y1, _, y2 in segments for v in (y1, y2)]
    return min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad

def distance_to_segment(px: float, py: float, segment: Segment) -> float:
    _, x1, y1, x2, y2 = segment
    dx, dy = x2 - x1, y2 - y1
    length_sq = dx * dx + dy * dy
    t = 0.0 if not length_sq else max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / length_sq))
    return math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))

def shared_run(a: list[Segment], b: list[Segment]) -> float:

    left, top, right, bottom = bounds(b, STACK_TOLERANCE)
    a_left, a_top, a_right, a_bottom = bounds(a, 0.0)
    if a_right < left or a_left > right or a_bottom < top or a_top > bottom:
        return 0.0
    a_start, a_end = (a[0][1], a[0][2]), (a[-1][3], a[-1][4])
    b_start, b_end = (b[0][1], b[0][2]), (b[-1][3], b[-1][4])
    joints = [
        joint
        for joint, other in ((a_end, b_start), (a_start, b_end))
        if math.dist(joint, other) <= STACK_TOLERANCE
    ]
    boxes = [bounds([segment], STACK_TOLERANCE) for segment in b]

    def near(px: float, py: float) -> bool:
        if not (left <= px <= right and top <= py <= bottom):
            return False
        if any(math.dist((px, py), joint) < CORNER_CLEARANCE for joint in joints):
            return False
        return any(
            bx0 <= px <= bx1 and by0 <= py <= by1
            and distance_to_segment(px, py, segment) <= STACK_TOLERANCE
            for segment, (bx0, by0, bx1, by1) in zip(b, boxes)
        )

    longest = run = 0
    for _, x1, y1, x2, y2 in a:
        steps = max(1, math.ceil(math.hypot(x2 - x1, y2 - y1) / SAMPLE_STEP))
        for i in range(steps):
            if near(x1 + (x2 - x1) * i / steps, y1 + (y2 - y1) * i / steps):
                run += 1
                longest = max(longest, run)
            else:
                run = 0
    return longest * SAMPLE_STEP

def stacked_connectors(
    path: Path, parsed: list[tuple[int, str, list[Segment], Offset]]
) -> list[str]:

    findings: list[str] = []
    for i, (line_a, label_a, segments_a, _) in enumerate(parsed):
        for line_b, label_b, segments_b, _ in parsed[i + 1 :]:
            shared = max(shared_run(segments_a, segments_b), shared_run(segments_b, segments_a))
            if shared > BORDER_MIN_RUN:
                findings.append(
                    f"{path.name}:{line_b}: {label_b} runs on top of {label_a}"
                    f" (line {line_a}) for about {shared:g}px, so a reader cannot tell them apart"
                    f" - move one route {SHARED_PORT_MIN:g}px sideways along that stretch"
                )
    return findings

def shared_ports(
    path: Path, nodes: list[Rect], ports: list[tuple[int, float, float, int, str, str, int, Offset]]
) -> list[str]:

    findings: list[str] = []
    reported: set[tuple[int, str]] = set()
    for i, (node_a, ax, ay, line_a, label_a, role_a, id_a, _) in enumerate(ports):
        for node_b, bx, by, line_b, label_b, role_b, id_b, frame in ports[i + 1 :]:
            if node_a != node_b or id_a == id_b or role_a != role_b:
                continue
            node = nodes[node_a]
            side_a, length, along_a = port_edge(ax, ay, node)
            side_b, _, along_b = port_edge(bx, by, node)
            if side_a != side_b or (node_a, side_a) in reported:
                continue
            minimum = SMALL_PORT_MIN if length < SMALL_EDGE else SHARED_PORT_MIN
            gap = abs(along_a - along_b)
            if gap >= minimum:
                continue
            reported.add((node_a, side_a))
            on_edge = sorted({
                (ident, role): port_edge(px, py, node)[2]
                for index, px, py, _line, _label, role, ident, _frame in ports
                if index == node_a and port_edge(px, py, node)[0] == side_a
            }.values())
            horizontal_edge = side_a in {"top", "bottom"}
            axis, origin = ("x", node.x - frame[0]) if horizontal_edge else ("y", node.y - frame[1])
            count = len(on_edge)
            room = length
            if room / (count + 1) < (SMALL_PORT_MIN if room < SMALL_EDGE else SHARED_PORT_MIN):
                room = math.ceil((count + 1) * SMALL_PORT_MIN / 4) * 4
                if room >= SMALL_EDGE:
                    room = math.ceil((count + 1) * SHARED_PORT_MIN / 4) * 4
            spots = ", ".join(f"{origin + room * k / (count + 1):.0f}" for k in range(1, count + 1))
            size = "width" if horizontal_edge else "height"
            grow = f"grow {node} to a {size} of {room:g}px, then " if room > length else ""
            verb = "leave" if role_a == "start" else "arrive at"
            findings.append(
                f"{path.name}:{line_b}: {label_b} and {label_a} (line {line_a}) both {verb}"
                f" the {side_a} edge of {node} (line {node.line}) only {gap:g}px apart"
                f" - {grow}space the {count} ports on that edge at {axis}={spots}"
                f" (evenly, rule 4), keeping their order"
            )
    return findings

def svg_spans(source: str) -> list[tuple[int, int]]:
    spans, depth, start = [], 0, 0
    for match in TAG_RE.finditer(source):
        if (match.group("tag") or "").lower() != "svg" or match.group("empty"):
            continue
        if match.group("close"):
            depth -= 1
            if depth == 0:
                spans.append((start, match.end()))
        else:
            if depth == 0:
                start = match.start()
            depth += 1
    return spans

def check(path: Path) -> list[str]:
    source = path.read_text(encoding="utf-8")
    spans = svg_spans(source)
    if len(spans) <= 1:
        return check_source(path, source)
    blank = lambda text: re.sub(r"[^\n]", " ", text)
    findings: list[str] = []
    for start, end in spans:
        findings.extend(check_source(path, blank(source[:start]) + source[start:end] + blank(source[end:])))
    return findings

def check_source(path: Path, source: str) -> list[str]:
    rects = parse_rects(source)
    nodes = [r for r in rects if r.w >= NODE_MIN_W and r.h >= NODE_MIN_H]
    masks = [
        r
        for r in rects
        if MASK_MIN_W <= r.w <= MASK_MAX_W and MASK_MIN_H <= r.h <= MASK_MAX_H
    ]

    findings: list[str] = []
    for mask in masks:
        for node in nodes:
            if node.offset <= mask.offset:
                continue
            dx, dy = overlap(mask, node)
            if dx <= 1.0 or dy <= 1.0 or contained(mask, node):
                continue
            moves = {
                "up": mask.bottom - node.y + MASK_CLEARANCE, "down": node.bottom - mask.y + MASK_CLEARANCE,
                "left": mask.right - node.x + MASK_CLEARANCE, "right": node.right - mask.x + MASK_CLEARANCE,
            }
            direction, by = min(moves.items(), key=lambda item: item[1])
            tx = mask.x - mask.frame[0] + {"left": -by, "right": by}.get(direction, 0.0)
            ty = mask.y - mask.frame[1] + {"up": -by, "down": by}.get(direction, 0.0)
            label = f"the label '{mask.name}'" if mask.name else f"the label mask at {mask.x:g},{mask.y:g}"
            findings.append(
                f"{path.name}:{mask.line}: {label} is covered by {node}, drawn later at line"
                f" {node.line}, by {dx:g}x{dy:g}px - move the label and its mask {direction} {by:g}px"
                f" (mask to {tx:g},{ty:g}), keeping it on its own arrow"
            )
            break
    findings.extend(overlaps(path, stroked_nodes(source)))
    findings.extend(check_connectors(path, source))
    return findings

def targets(args: argparse.Namespace) -> list[Path]:
    if args.all:
        return sorted(ASSET_DIR.glob("*.html"))
    return [Path(p) for p in args.files]

def main() -> int:
    parser = argparse.ArgumentParser(description=DESCRIPTION)
    parser.add_argument("files", nargs="*", help="HTML diagrams to check")
    parser.add_argument("--all", action="store_true", help="check every shipped asset")
    args = parser.parse_args()

    paths = targets(args)
    if not paths:
        parser.error("pass one or more files, or --all")

    findings: list[str] = []
    for path in paths:
        if not path.exists():
            findings.append(f"{path}: file not found")
            continue
        findings.extend(check(path))

    for finding in findings:
        print(finding)
    print(f"Summary: {len(paths)} file(s) checked, {len(findings)} finding(s).")
    return 1 if findings else 0

if __name__ == "__main__":
    sys.exit(main())
