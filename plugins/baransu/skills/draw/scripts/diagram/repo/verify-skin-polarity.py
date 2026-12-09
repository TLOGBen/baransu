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

RANK_ATTRS = ("data-share", "data-value", "data-size")

ELEMENT_RE = re.compile(
    r"<(?P<tag>rect|circle|path|ellipse|polygon)\b(?P<attrs>[^>]*?)/?>", re.IGNORECASE
)
ATTR_RE = re.compile(
    r"""(?P<name>[\w:-]+)\s*=\s*(?P<quote>["'])(?P<value>.*?)(?P=quote)""",
    re.DOTALL,
)
RGB_RE = re.compile(r"^\s*rgba?\(\s*(?P<body>.*?)\s*\)\s*$", re.IGNORECASE)
HEX_RE = re.compile(
    r"^\s*#(?P<hex>[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\s*$"
)
PAPER_VAR_RE = re.compile(r"--color-paper\s*:\s*(?P<value>[^;}]+)", re.IGNORECASE)

COMMENT_RE = re.compile(r"<!--(?:-?>|.*?--!?>)", re.DOTALL)
COPY_RE = re.compile(
    r"<!--(?:-?>|.*?--!?>)|<(?P<tag>text|desc|p|h1|h2|h3|h4|li|figcaption)\b[^>]*>(?P<body>(?:<!--(?:-?>|.*?--!?>)|(?!<!--).)*?)</(?P=tag)>",
    re.IGNORECASE | re.DOTALL,
)
TAG_RE = re.compile(r"<[^>]+>")

LUMINANCE = "luminance"
CONTRAST = "contrast"

TONE_TERMS = (
    (r"(?:more|higher|greater|stronger) contrast", CONTRAST, +1),
    (r"(?:less|lower|weaker) contrast", CONTRAST, -1),
    (r"darker|darkest|deeper|deepest", LUMINANCE, -1),
    (r"lighter|lightest|paler|palest", LUMINANCE, +1),
    (r"stronger|strongest|bolder|boldest|denser|densest", CONTRAST, +1),
    (r"weaker|weakest|fainter|faintest|softer|softest", CONTRAST, -1),
)
TONE_ALT = "|".join(term[0] for term in TONE_TERMS)

MAGNITUDE_TERMS = (
    (
        r"largest|larger|biggest|bigger|greatest|greater|highest|higher|"
        r"longest|longer|tallest|taller|most|more",
        +1,
    ),
    (
        r"smallest|smaller|fewest|fewer|lowest|lower|shortest|shorter|"
        r"lesser|least|less",
        -1,
    ),
)
MAGNITUDE_ALT = "|".join(term[0] for term in MAGNITUDE_TERMS)

CONNECTOR = (
    r"(?:is|are|was|were|means?|equals?|indicates?|shows?|represents?|denotes?|"
    r"marks?|signals?|reads as|maps to|stands for|=|->|→)"
)
CLAIM_RE = re.compile(
    r"\b(?P<tone>" + TONE_ALT + r")\b(?:\s+\w+){0,2}?\s+" + CONNECTOR + r"\s+"
    r"(?:the\s+|a\s+|an\s+)?(?P<magnitude>" + MAGNITUDE_ALT + r")\b",
    re.IGNORECASE,
)
MIRROR_RE = re.compile(
    r"\b(?P<magnitude>" + MAGNITUDE_ALT + r")\b(?:\s+\w+){0,2}?\s+" + CONNECTOR + r"\s+"
    r"(?:the\s+|a\s+|an\s+)?(?P<tone>" + TONE_ALT + r")\b",
    re.IGNORECASE,
)

LOOSE_GAP = r"(?:\W+\w+){0,6}?\W+"
LOOSE_CLAIM_RE = re.compile(
    r"\b(?:" + TONE_ALT + r")\b" + LOOSE_GAP + r"(?:" + MAGNITUDE_ALT + r")\b"
    r"|\b(?:" + MAGNITUDE_ALT + r")\b" + LOOSE_GAP + r"(?:" + TONE_ALT + r")\b",
    re.IGNORECASE,
)

EXCERPT_CHARS = 76
MIN_RAMP_MEMBERS = 3
LUMINANCE_EPSILON = 1e-4
CONTRAST_EPSILON = 1e-3

DRAWN_AS = {
    (LUMINANCE, 1): "lighter",
    (LUMINANCE, -1): "darker",
    (CONTRAST, 1): "stronger",
    (CONTRAST, -1): "weaker",
}

class Member:

    __slots__ = ("rank", "alpha", "ink", "offset")

    def __init__(self, rank, alpha, ink, offset):
        self.rank = rank
        self.alpha = alpha
        self.ink = ink
        self.offset = offset

class Claim:

    __slots__ = (
        "axis", "tone_dir", "magnitude_dir", "phrase", "copy", "offset", "span"
    )

    def __init__(self, axis, tone_dir, magnitude_dir, phrase, copy, offset, span):
        self.axis = axis
        self.tone_dir = tone_dir
        self.magnitude_dir = magnitude_dir
        self.phrase = phrase
        self.copy = copy
        self.offset = offset
        self.span = span

    @property
    def expected(self):
        return self.tone_dir * self.magnitude_dir

def line_of(source, offset):
    return source.count("\n", 0, offset) + 1

def plain(body):
    return " ".join(html.unescape(TAG_RE.sub("", COMMENT_RE.sub("", body))).split())

def excerpt(text):
    if len(text) <= EXCERPT_CHARS:
        return text
    return text[: EXCERPT_CHARS - 1] + "…"

def parse_hex_fill(value):
    match = HEX_RE.match(value)
    if match is None:
        return None
    digits = match.group("hex")
    if len(digits) in (3, 4):
        digits = "".join(character * 2 for character in digits)
    channels = tuple(float(int(digits[index : index + 2], 16)) for index in (0, 2, 4))
    alpha = 1.0 if len(digits) == 6 else int(digits[6:8], 16) / 255.0
    return channels, alpha

def parse_channel(token):
    token = token.strip()
    try:
        if token.endswith("%"):
            value = float(token[:-1]) * 2.55
        else:
            value = float(token)
    except ValueError:
        return None
    return value if 0.0 <= value <= 255.0 else None

def parse_alpha(token):
    token = token.strip()
    try:
        value = float(token[:-1]) / 100.0 if token.endswith("%") else float(token)
    except ValueError:
        return None
    return value if 0.0 <= value <= 1.0 else None

def parse_rgb(value):
    match = RGB_RE.match(value)
    if match is None:
        return None
    body = match.group("body")
    if body.count("/") > 1:
        return None
    color_part, separator, alpha_part = body.partition("/")
    if "," in color_part:
        parts = [part.strip() for part in color_part.split(",")]
        if separator:
            return None
        elif len(parts) == 4:
            alpha_part = parts.pop()
            separator = "/"
        elif len(parts) != 3:
            return None
    else:
        parts = color_part.split()
        if len(parts) != 3:
            return None
    channels = tuple(parse_channel(part) for part in parts)
    if any(channel is None for channel in channels):
        return None
    alpha = parse_alpha(alpha_part) if separator else 1.0
    if alpha is None:
        return None
    return channels, alpha

def parse_fill(value):
    return parse_rgb(value) or parse_hex_fill(value)

UNREADABLE = object()

def painted_fill(attrs):
    parsed = parse_fill(attrs.get("fill", ""))
    if parsed is None:
        return None
    ink, alpha = parsed
    for name in ("fill-opacity", "opacity"):
        if name not in attrs:
            continue
        token = attrs[name].strip()
        try:
            value = float(token[:-1]) / 100.0 if token.endswith("%") else float(token)
        except ValueError:
            return UNREADABLE
        if not math.isfinite(value):
            return UNREADABLE
        alpha *= max(0.0, min(1.0, value))
    return ink, alpha

def srgb_to_linear(channel):
    ratio = channel / 255.0
    return ratio / 12.92 if ratio <= 0.04045 else ((ratio + 0.055) / 1.055) ** 2.4

def relative_luminance(rgb):
    red, green, blue = (srgb_to_linear(channel) for channel in rgb)
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue

def composite(ink, alpha, paper):
    return tuple(ink[index] * alpha + paper[index] * (1.0 - alpha) for index in range(3))

def contrast_ratio(first, second):
    return (max(first, second) + 0.05) / (min(first, second) + 0.05)

def resolve_paper(source):
    match = PAPER_VAR_RE.search(source)
    if match is not None:
        parsed = parse_fill(match.group("value"))
        if parsed is not None and parsed[1] == 1.0:
            return parsed[0]
    for element in ELEMENT_RE.finditer(source):
        if element.group("tag").lower() != "rect":
            continue
        attrs = {}
        for attribute in ATTR_RE.finditer(element.group("attrs")):
            if attribute.group("name") not in attrs:
                attrs[attribute.group("name")] = attribute.group("value")
        if attrs.get("width") != "100%" or attrs.get("height") != "100%":
            continue
        parsed = parse_fill(attrs.get("fill", ""))
        if parsed is not None and parsed[1] == 1.0:
            return parsed[0]
    return None

def collect_members(source, unreadable=None):
    merged = []
    index_by_signature = {}
    for match in ELEMENT_RE.finditer(source):
        attrs = {}
        for attribute in ATTR_RE.finditer(match.group("attrs")):
            name = attribute.group("name")
            if name not in attrs:
                attrs[name] = attribute.group("value")
        paint = painted_fill(attrs)
        signature = (
            match.group("tag").lower(),
            attrs.get("x"),
            attrs.get("y"),
            attrs.get("width"),
            attrs.get("height"),
            attrs.get("cx"),
            attrs.get("cy"),
            attrs.get("r"),
            attrs.get("d"),
            attrs.get("points"),
        )
        twinnable = any(value is not None for value in signature[1:])
        position = index_by_signature.get(signature) if twinnable else None
        if position is None:
            merged.append([dict(attrs), match.start(), paint])
            if twinnable:
                index_by_signature[signature] = len(merged) - 1
            continue
        existing = merged[position]
        for name, value in attrs.items():
            parsed_fill = paint if name == "fill" else None
            if name not in existing[0] or (
                name == "fill"
                and (
                    parsed_fill is UNREADABLE
                    or (parsed_fill is not None and 0.0 <= parsed_fill[1] < 1.0)
                )
            ):
                existing[0][name] = value
                if name == "fill":
                    existing[2] = paint
        existing[1] = min(existing[1], match.start())

    groups = {}
    for attrs, offset, parsed in merged:
        if parsed is None:
            continue
        rank = None
        for name in RANK_ATTRS:
            if name in attrs:
                try:
                    rank = float(attrs[name])
                except ValueError:
                    rank = None
                break
        if rank is None or rank != rank:
            continue
        if parsed is UNREADABLE:
            if unreadable is not None:
                unreadable.append(offset)
            continue
        ink, alpha = parsed
        if not 0.0 <= alpha < 1.0:
            continue
        groups.setdefault(ink, []).append(Member(rank, alpha, ink, offset))
    return groups

def direction(values, epsilon):
    pairs = list(zip(values, values[1:]))
    if not pairs:
        return 0
    if all(later - earlier > epsilon for earlier, later in pairs):
        return 1
    if all(earlier - later > epsilon for earlier, later in pairs):
        return -1
    return 0

def classify_tone(word):
    for term, axis, sign in TONE_TERMS:
        if re.fullmatch(term, word, re.IGNORECASE):
            return axis, sign
    return None

def classify_magnitude(word):
    for term, sign in MAGNITUDE_TERMS:
        if re.fullmatch(term, word, re.IGNORECASE):
            return sign
    return None

def parse_claims(source):
    claims = []
    for match in COPY_RE.finditer(source):
        if match.group("body") is None:
            continue
        copy = plain(match.group("body"))
        if not copy:
            continue
        seen = set()
        for pattern in (CLAIM_RE, MIRROR_RE):
            for hit in pattern.finditer(copy):
                tone = classify_tone(hit.group("tone"))
                magnitude = classify_magnitude(hit.group("magnitude"))
                if tone is None or magnitude is None:
                    continue
                axis, tone_dir = tone
                key = (axis, tone_dir, magnitude, hit.group("tone").lower())
                if key in seen:
                    continue
                seen.add(key)
                claims.append(
                    Claim(
                        axis, tone_dir, magnitude, hit.group(0), copy,
                        match.start(), hit.span(),
                    )
                )
    return claims

def find_unparsed(source, claims):
    bound = {}
    for claim in claims:
        bound.setdefault(claim.offset, []).append(claim.span)

    unparsed = []
    for match in COPY_RE.finditer(source):
        if match.group("body") is None:
            continue
        copy = plain(match.group("body"))
        if not copy:
            continue
        spans = bound.get(match.start(), [])
        for hit in LOOSE_CLAIM_RE.finditer(copy):
            start, end = hit.span()
            if any(start < known_end and known_start < end for known_start, known_end in spans):
                continue
            unparsed.append((hit.group(0), copy, match.start()))
    return unparsed

def check(path):
    source = path.read_text(encoding="utf-8")
    claims = parse_claims(source)
    unparsed = find_unparsed(source, claims)
    if not claims and not unparsed:
        return [], False

    findings = []
    for phrase, copy, offset in unparsed:
        findings.append(
            '{}:{}: copy reads as a directional tone claim - "{}" in "{}" - but no '
            "supported sentence form binds it, so it would go unchecked. Rephrase it "
            "as <tone> <is|means|represents> <magnitude> (\"stronger contrast is "
            "larger\"), or separate the two words so it no longer reads as a "
            "claim".format(path.name, line_of(source, offset), phrase, excerpt(copy))
        )
    if not claims:
        return findings, True
    paper = resolve_paper(source)
    if paper is None:
        for claim in claims:
            findings.append(
                '{}:{}: copy claims "{}" but the file declares no paper color '
                "(--color-paper, or a full-bleed backdrop rect), so the ramp cannot be "
                "composited and the claim cannot be checked".format(
                    path.name, line_of(source, claim.offset), claim.phrase
                )
            )
        return findings, True

    unreadable = []
    groups = collect_members(source, unreadable)
    for offset in unreadable:
        findings.append(
            "{}:{}: a ranked fill declares an unreadable fill-opacity or opacity, so "
            "its contrast cannot be composited. Use a finite number or percentage, "
            "or remove the attribute".format(path.name, line_of(source, offset))
        )
    ramp = max(groups.values(), key=len) if groups else []
    if len(ramp) < MIN_RAMP_MEMBERS:
        for claim in claims:
            findings.append(
                '{}:{}: copy claims "{}" but only {} rank-bearing translucent fill(s) '
                "share one ink color, so there is no ramp to check it against. Give every "
                "ramp member a rank attribute ({}) or drop the directional claim".format(
                    path.name,
                    line_of(source, claim.offset),
                    claim.phrase,
                    len(ramp),
                    ", ".join(RANK_ATTRS),
                )
            )
        return findings, True

    ramp = sorted(ramp, key=lambda member: member.rank)
    ranks = [member.rank for member in ramp]
    if direction(ranks, 0.0) != 1:
        for claim in claims:
            findings.append(
                '{}:{}: copy claims "{}" but the ramp\'s ranks are not distinct ({}), '
                "so no member is unambiguously larger than another".format(
                    path.name,
                    line_of(source, claim.offset),
                    claim.phrase,
                    ", ".join("{:g}".format(rank) for rank in ranks),
                )
            )
        return findings, True

    paper_luminance = relative_luminance(paper)
    luminances = []
    contrasts = []
    for member in ramp:
        luminance = relative_luminance(composite(member.ink, member.alpha, paper))
        luminances.append(luminance)
        contrasts.append(contrast_ratio(luminance, paper_luminance))

    measured = {
        LUMINANCE: direction(luminances, LUMINANCE_EPSILON),
        CONTRAST: direction(contrasts, CONTRAST_EPSILON),
    }
    ink = ramp[0].ink
    described = "rgba({:g},{:g},{:g}) at {} over #{:02x}{:02x}{:02x}".format(
        ink[0],
        ink[1],
        ink[2],
        " -> ".join("{:g}".format(member.alpha) for member in ramp),
        int(round(paper[0])),
        int(round(paper[1])),
        int(round(paper[2])),
    )

    for claim in claims:
        actual = measured[claim.axis]
        line = line_of(source, claim.offset)
        if actual == 0:
            series = luminances if claim.axis == LUMINANCE else contrasts
            findings.append(
                '{}:{}: copy claims "{}" but the ramp\'s {} does not move strictly one '
                "way as rank rises ({}: {}), so the claim cannot be substantiated".format(
                    path.name,
                    line,
                    claim.phrase,
                    claim.axis,
                    described,
                    ", ".join("{:.4f}".format(value) for value in series),
                )
            )
            continue
        if actual == claim.expected:
            continue
        remedy = (
            "Name the ramp by contrast against the paper "
            '("stronger contrast is larger"), which stays true when the skin flips, '
            "rather than inverting the word for this one variant"
            if claim.axis == LUMINANCE
            else "Fix the claim or the ramp so they state one thing"
        )
        findings.append(
            '{}:{}: copy claims "{}" - "{}" - but the ramp draws larger as {} ({}). '
            "{}".format(
                path.name,
                line,
                claim.phrase,
                excerpt(claim.copy),
                DRAWN_AS[(claim.axis, actual)],
                described,
                remedy,
            )
        )
    return findings, True

def targets(args):
    if args.all:
        return sorted(ASSET_DIR.glob("*.html"))
    return [Path(candidate) for candidate in args.paths]

def main():
    parser = argparse.ArgumentParser(
        description="Verify a legend's tone claim against the ramp the file draws.",
        epilog=(
            "EXAMPLES:\n"
            "  # every shipped asset\n"
            "  python3 scripts/verify-skin-polarity.py --all\n"
            "\n"
            "  # one variant, while editing it\n"
            "  python3 scripts/verify-skin-polarity.py \\\n"
            "      assets/diagram/example-treemap-dark.html\n"
            "\n"
            "  # a light/dark pair, to prove one sentence serves both\n"
            "  python3 scripts/verify-skin-polarity.py \\\n"
            "      assets/diagram/example-treemap.html \\\n"
            "      assets/diagram/example-treemap-dark.html\n"
            "\n"
            "EXIT: 0 clean, 1 findings, 2 usage.\n"
        ),
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("paths", nargs="*", help="HTML files to check")
    parser.add_argument("--all", action="store_true", help="check every shipped asset")
    args = parser.parse_args()
    if not args.all and not args.paths:
        parser.print_help()
        return 2

    findings = []
    checked = 0
    claiming = 0
    for path in targets(args):
        if not path.exists():
            print("error: {} does not exist".format(path), file=sys.stderr)
            return 2
        file_findings, made_claim = check(path)
        findings.extend(file_findings)
        checked += 1
        claiming += 1 if made_claim else 0

    for finding in findings:
        print(finding)
    if findings:
        print(
            "\n{} skin-polarity finding(s) across {} file(s).".format(len(findings), checked)
        )
        return 1
    print(
        "OK skin polarity: {} file(s), {} making a directional tone claim, "
        "every claim matches its composited ramp".format(checked, claiming)
    )
    return 0

if __name__ == "__main__":
    for _stream in (sys.stdout, sys.stderr):
        if hasattr(_stream, "reconfigure"):
            _stream.reconfigure(encoding="utf-8")
    raise SystemExit(main())
