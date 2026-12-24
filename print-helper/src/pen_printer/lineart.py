"""Turn a scan of a line drawing (sheet music, text, a diagram) into pen strokes.

Shading a scan like a photo destroys lines thinner than the shading. Here thin parts become the line
along their middle, and solid parts, such as noteheads, are filled with rings. Results are in mm.
"""

import math

import numpy as np
from PIL import Image
from scipy import ndimage
from skimage.filters import apply_hysteresis_threshold
from skimage.measure import approximate_polygon, find_contours
from skimage.morphology import skeletonize

from .centerline import DOT, Stroke, trace_skeleton

SOLID = 0.65
"""Parts at least this wide are filled: a single pen line would not cover them."""
PEN = 0.4
CORNER = 0.35
SPECK = 0.15
"""Dirt on the scan: anything smaller than this in both directions."""
TOLERANCE = 0.05

MIN_PAPER = 0.6
MAX_SHADED = 0.004


def _darkness(picture: Image.Image) -> np.ndarray:
    """0 = paper, whatever its shade, to 1 = black."""
    light = np.asarray(picture.convert("L"), np.float32) / 255
    paper = float(np.percentile(light, 90))
    return np.clip(1 - light / max(paper, 0.05), 0, 1)


def is_line_art(picture: Image.Image) -> bool:
    """Mostly paper, with ink that is either there or not. Soft edges are fine; shaded areas are not."""
    if picture.convert("L").getextrema()[1] < 128:
        return False
    dark = _darkness(picture)
    if dark.max() < 0.5 or (dark < 0.15).mean() < MIN_PAPER:
        return False
    # A shaded area is grey where its surroundings are just as grey.
    spread = ndimage.maximum_filter(dark, 5) - ndimage.minimum_filter(dark, 5)
    return float(((dark > 0.15) & (dark < 0.75) & (spread < 0.25)).mean()) < MAX_SHADED


def trace(picture: Image.Image, width: float, height: float) -> list[Stroke]:
    """The strokes of a drawing that is width x height mm."""
    dark = _darkness(picture)
    rows, cols = dark.shape
    scale = cols / width  # pixels per mm
    mask = np.pad(apply_hysteresis_threshold(dark, 0.35, 0.5), 1)

    def place(line) -> Stroke:
        return [((c - 0.5) / scale, (r - 0.5) * height / rows) for r, c in line]

    parts, _ = ndimage.label(mask, structure=np.ones((3, 3)))
    boxes = ndimage.find_objects(parts)
    dots: list[Stroke] = []
    for i, (r, c) in enumerate(boxes, 1):
        size = max(r.stop - r.start, c.stop - c.start) / scale
        if size < SOLID:  # a speck, or a dot too small to have a direction
            here = parts[r, c] == i
            mask[r, c] &= ~here
            if size >= SPECK:
                y, x = ((v.start + v.stop - 1) / 2 for v in (r, c))
                half = DOT / 2 * scale
                dots.append(place([(y - half, x), (y + half, x)]))

    depth = ndimage.distance_transform_edt(mask)
    solid = np.zeros_like(mask)
    strokes: list[Stroke] = []
    # The middle of each solid part, grown back to its edge. Box by box: they are a small part of the page.
    reach = SOLID / 2 * scale
    cores, _ = ndimage.label(depth > reach, structure=np.ones((3, 3)))
    margin = math.ceil(reach) + 2
    for i, (r, c) in enumerate(ndimage.find_objects(cores), 1):
        box = slice(max(0, r.start - margin), r.stop + margin), slice(max(0, c.start - margin), c.stop + margin)
        part = (ndimage.distance_transform_edt(cores[box] != i) <= reach) & mask[box]
        solid[box] |= part
        strokes += [
            place(approximate_polygon(np.array(s) + (box[0].start, box[1].start), TOLERANCE * scale))
            for s in _rings(np.pad(part, 1), scale)
        ]

    skeleton = skeletonize(mask) & ~solid
    _drop_corners(skeleton, solid, scale)
    for line in trace_skeleton(skeleton, depth):
        strokes.append(place(approximate_polygon(np.array(line, float), TOLERANCE * scale)))
    return dots + [s for s in strokes if len(s) > 1 and sum(map(math.dist, s, s[1:])) > 0]


def _rings(part: np.ndarray, scale: float) -> list:
    """Fill a padded solid part: rings one pen width apart, then a line along what is left inside."""
    inside = ndimage.distance_transform_edt(part)
    level, out = PEN / 2 * scale, []
    while level < inside.max():
        out += [ring - 1 for ring in find_contours(inside, level)]
        level += PEN * scale
    # The last ring covers half a pen width further in.
    hollow = inside > level - PEN / 2 * scale
    out += [np.array(line, float) - 1 for line in trace_skeleton(skeletonize(hollow), inside) if len(line) > 1]
    return out


def _drop_corners(skeleton: np.ndarray, solid: np.ndarray, scale: float) -> None:
    """Remove what thinning leaves at the corners of solid parts: short lines leading nowhere. A short
    line between two solid parts, like the bar of a heavy e, stays."""
    around = np.ones((3, 3))
    lines, _ = ndimage.label(skeleton, structure=around)
    for i, (r, c) in enumerate(ndimage.find_objects(lines), 1):
        if max(r.stop - r.start, c.stop - c.start) > CORNER * scale:
            continue
        box = slice(max(0, r.start - 3), r.stop + 3), slice(max(0, c.start - 3), c.stop + 3)
        here = lines[box] == i
        contacts = ndimage.label(ndimage.binary_dilation(here, around, iterations=2) & solid[box], structure=around)[1]
        if contacts == 1:
            skeleton[box] &= ~here
