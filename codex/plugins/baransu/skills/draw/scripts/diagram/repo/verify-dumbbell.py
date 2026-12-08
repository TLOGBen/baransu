#!/usr/bin/env python3
from __future__ import annotations

import argparse
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent.parent
REFERENCE = ROOT / "references/diagram/type-bar.md"

PLOT_X0 = 200
PLOT_WIDTH = 760
MIN_GAP_PX = 16

ALL_ZERO_SPAN = 1.0

PAPER_LIGHT, PAPER_DARK = "#f5f5f5", "#2d3142"
WCAG_NON_TEXT = 3.0

CONNECTORS = [
    ("connector (light)", "#2d3142", 0.55, PAPER_LIGHT),
    ("connector (dark)", "#f5f5f5", 0.40, PAPER_DARK),
]
ENDPOINT_STROKES = [
    ("solid endpoint stroke (light)", "#2d3142", PAPER_LIGHT),
    ("solid endpoint stroke (dark)", "#f5f5f5", PAPER_DARK),
]
REQUIRED_TOKENS = [
    "rgba(45,49,66,0.55)",
    "rgba(245,245,245,0.40)",
]

class DomainError(ValueError):
    pass

def _nice_magnitude(value: float) -> float:
    magnitude = abs(value)
    if magnitude == 0:
        return 0.0
    exponent = math.floor(math.log10(magnitude))
    base = 10.0 ** exponent
    if base == 0.0:
        return magnitude
    for step in (1.0, 2.0, 2.5, 5.0, 10.0):
        candidate = step * base
        if candidate >= magnitude:
            return candidate if math.isfinite(candidate) else magnitude
    return 10.0 * base

def resolve_domain(values):
    numbers = [float(v) for v in values]
    if not numbers:
        raise DomainError("no values: a dumbbell needs at least one pair")
    if any(math.isnan(v) or math.isinf(v) for v in numbers):
        raise DomainError("non-finite value in input")

    low, high = min(numbers), max(numbers)

    if low == 0.0 and high == 0.0:
        floor, ceiling = 0.0, ALL_ZERO_SPAN
    elif low >= 0.0:
        floor, ceiling = 0.0, _nice_magnitude(high)
    elif high <= 0.0:
        floor, ceiling = -_nice_magnitude(low), 0.0
    else:
        floor, ceiling = -_nice_magnitude(low), _nice_magnitude(high)

    if not ceiling > floor:
        raise DomainError(
            "degenerate domain %r..%r from values %r" % (floor, ceiling, numbers)
        )
    return floor, ceiling

def scale(value: float, floor: float, ceiling: float) -> float:
    span = ceiling - floor
    if span <= 0:
        raise DomainError("non-positive span %r" % (span,))
    if math.isinf(span):
        ratio = (float(value) / 2 - floor / 2) / (ceiling / 2 - floor / 2)
    else:
        ratio = (float(value) - floor) / span
    return PLOT_X0 + ratio * PLOT_WIDTH

def is_truncated(values, floor: float, ceiling: float) -> bool:
    resolved_floor, resolved_ceiling = resolve_domain(values)
    return (floor, ceiling) != (resolved_floor, resolved_ceiling)

def _channel(component: int) -> float:
    fraction = component / 255.0
    if fraction <= 0.04045:
        return fraction / 12.92
    return ((fraction + 0.055) / 1.055) ** 2.4

def relative_luminance(color: str) -> float:
    value = color.lstrip("#")
    red, green, blue = (int(value[i:i + 2], 16) for i in (0, 2, 4))
    return 0.2126 * _channel(red) + 0.7152 * _channel(green) + 0.0722 * _channel(blue)

def contrast(foreground: str, background: str) -> float:
    first, second = relative_luminance(foreground), relative_luminance(background)
    lighter, darker = max(first, second), min(first, second)
    return (lighter + 0.05) / (darker + 0.05)

def composite(foreground: str, alpha: float, background: str) -> str:
    fore = [int(foreground.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)]
    back = [int(background.lstrip("#")[i:i + 2], 16) for i in (0, 2, 4)]
    blended = [round(fore[i] * alpha + back[i] * (1 - alpha)) for i in range(3)]
    return "#%02x%02x%02x" % tuple(blended)

def check_domain_rules():
    findings = []
    cases = [
        ("all zero", [0, 0, 0, 0]),
        ("zero-touching positive", [0, 0, 5, 12]),
        ("zero-touching negative", [-12, -5, 0, 0]),
        ("all positive", [18, 66, 34, 71]),
        ("all negative", [-71, -34, -66, -18]),
        ("crossing zero", [-20, 5, 40, -3]),
        ("single identical pair", [7, 7]),
        ("tiny magnitudes", [0.0004, 0.0009]),
        ("small positive magnitudes", [4e-13, 9e-13]),
        ("small negative magnitudes", [-9e-13, -4e-13]),
        ("small crossing-zero magnitudes", [-4e-13, 9e-13]),
        ("small zero-touching magnitudes", [0, 9e-13]),
    ]
    for label, values in cases:
        try:
            floor, ceiling = resolve_domain(values)
        except DomainError as error:
            findings.append("%s: domain unresolved (%s)" % (label, error))
            continue
        if not ceiling > floor:
            findings.append("%s: ceil %r not above floor %r" % (label, ceiling, floor))
            continue
        for value in values:
            x = scale(value, floor, ceiling)
            if not math.isfinite(x):
                findings.append("%s: non-finite coordinate for %r" % (label, value))
            elif not (PLOT_X0 - 1e-6 <= x <= PLOT_X0 + PLOT_WIDTH + 1e-6):
                findings.append(
                    "%s: %r maps to %.3f, outside the plot area" % (label, value, x)
                )
    return findings

def check_contrast_rules():
    findings = []
    for label, ink, alpha, paper in CONNECTORS:
        ratio = contrast(composite(ink, alpha, paper), paper)
        if ratio < WCAG_NON_TEXT:
            findings.append(
                "%s: %.3f:1 against paper, under the %.1f:1 WCAG 1.4.11 asks"
                % (label, ratio, WCAG_NON_TEXT)
            )
    for label, stroke, paper in ENDPOINT_STROKES:
        ratio = contrast(stroke, paper)
        if ratio < WCAG_NON_TEXT:
            findings.append(
                "%s: %.3f:1 against paper, under the %.1f:1 WCAG 1.4.11 asks"
                % (label, ratio, WCAG_NON_TEXT)
            )
    return findings

def check_reference(path: Path):
    findings = []
    if not path.is_file():
        return ["reference not found: %s" % path]
    text = path.read_text(encoding="utf-8")
    if "Dumbbell" not in text:
        return ["reference %s carries no dumbbell section to check" % path.name]
    for token in REQUIRED_TOKENS:
        if token not in text:
            findings.append(
                "reference does not document %s, so the checked value is not the "
                "shipped one" % token
            )
    if not re.search(r"\bfloor\b", text) or not re.search(r"\bceil\b", text):
        findings.append("reference does not name the domain bounds the formula uses")
    return findings

def main(argv=None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify the dumbbell's domain and non-text-contrast rules."
    )
    parser.add_argument(
        "--reference", type=Path, default=REFERENCE,
        help="path to type-bar.md (default: the shipped reference)",
    )
    args = parser.parse_args(argv)

    findings = []
    findings += check_domain_rules()
    findings += check_contrast_rules()
    findings += check_reference(args.reference)

    if findings:
        for finding in findings:
            sys.stderr.write("FAIL dumbbell: %s\n" % finding)
        sys.stderr.write("Summary: %d finding(s).\n" % len(findings))
        return 1
    sys.stdout.write(
        "OK dumbbell: domain resolves finitely over every sign case "
        "(including all-zero), and the documented connector and endpoint "
        "boundary clear 3:1 in both themes\n"
    )
    return 0

if __name__ == "__main__":
    sys.exit(main())
