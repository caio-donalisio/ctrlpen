"""Turn a thin filled shape into the strokes a pen would draw it with.

Some apps print letters and table borders as filled shapes. Following their outline would draw every
line twice, so the shape is thinned to its center line instead. Units are mm.
"""

import math
from functools import lru_cache

import numpy as np
from scipy import ndimage
from skimage.draw import polygon
from skimage.measure import approximate_polygon
from skimage.morphology import skeletonize

MAX_THICKNESS = 1.5
"""Anything thicker than this can't pass for a pen line."""

FINE_PX_PER_MM = 30.0
COARSE_PX_PER_MM = 6.0
MAX_PIXELS = 4e6
TOLERANCE = 0.03
DOT = 0.2
WHISKER_REACH = 1.6
WHISKER_TIP = 0.4
STRAIGHT_THROUGH = math.cos(math.radians(135))

Point = tuple[float, float]
Stroke = list[Point]


def centerline(subpaths: list[Stroke], even_odd: bool) -> list[Stroke] | None:
    """Strokes along the middle of the shape, or None if it is too thick to be a pen line."""
    points = [p for s in subpaths for p in s]
    if not points:
        return []
    x0, y0 = min(p[0] for p in points), min(p[1] for p in points)
    # Letters repeat all over a page: solve each shape once, relative to its own corner.
    shape = tuple(tuple((round(x - x0, 3), round(y - y0, 3)) for x, y in s) for s in subpaths)
    strokes = _solve(shape, even_odd)
    if strokes is None:
        return None
    return [[(x + x0, y + y0) for x, y in s] for s in strokes]


@lru_cache(maxsize=4096)
def _solve(shape: tuple[tuple[Point, ...], ...], even_odd: bool) -> list[Stroke] | None:
    w = max(p[0] for s in shape for p in s)
    h = max(p[1] for s in shape for p in s)
    if min(w, h) <= MAX_THICKNESS and _is_box(shape, w, h):
        return [_bar(0, 0, w, h)]

    scale = min(FINE_PX_PER_MM, max(COARSE_PX_PER_MM, math.sqrt(MAX_PIXELS / max(w * h, 1e-9))))
    if not w * h * scale**2 <= 2 * MAX_PIXELS:  # also catches NaN
        return None  # far larger than any sheet, even at the coarsest scale
    mask = _fill(shape, w, h, scale, even_odd)
    if not mask.any():
        return [_bar(0, 0, w, h)]
    depth = ndimage.distance_transform_edt(mask)
    if 2 * depth.max() / scale > MAX_THICKNESS:
        return None

    strokes: list[Stroke] = []
    parts, _ = ndimage.label(mask, structure=np.ones((3, 3)))
    for i, box in enumerate(ndimage.find_objects(parts), 1):
        part = np.pad(parts[box] == i, 1)
        part_depth = np.pad(depth[box], 1)
        top, left = box[0].start - 1, box[1].start - 1
        lines = trace_skeleton(skeletonize(part), part_depth)
        drawn = sum(math.dist(a, b) for s in lines for a, b in zip(s, s[1:]))
        if drawn < part_depth[part].max():  # as wide as it is long: a dot
            rows, cols = np.nonzero(part)
            cy, cx = (rows.mean() + top - PAD) / scale, (cols.mean() + left - PAD) / scale
            strokes.append([(cx, cy - DOT / 2), (cx, cy + DOT / 2)])
            continue
        for line in lines:
            line = approximate_polygon(np.array(line, float), TOLERANCE * scale)
            strokes.append([((c + left - PAD) / scale, (r + top - PAD) / scale) for r, c in line])
    return strokes


def _is_box(shape: tuple[tuple[Point, ...], ...], w: float, h: float) -> bool:
    return len(shape) == 1 and all(min(x, w - x) < 1e-3 and min(y, h - y) < 1e-3 for x, y in shape[0])


def _bar(x: float, y: float, w: float, h: float) -> Stroke:
    """The middle of a w x h bar, pulled in at the ends by half its thickness."""
    inset = min(w, h) / 2
    half = max(max(w, h) / 2 - inset, DOT / 2)
    cx, cy = x + w / 2, y + h / 2
    return [(cx - half, cy), (cx + half, cy)] if w >= h else [(cx, cy - half), (cx, cy + half)]


PAD = 2


def _fill(shape, w: float, h: float, scale: float, even_odd: bool) -> np.ndarray:
    size = (int(h * scale) + 2 * PAD + 1, int(w * scale) + 2 * PAD + 1)
    winding = np.zeros(size, np.int16)
    for sub in shape:
        xs = np.array([p[0] for p in sub]) * scale + PAD
        ys = np.array([p[1] for p in sub]) * scale + PAD
        area = np.dot(xs, np.roll(ys, -1)) - np.dot(ys, np.roll(xs, -1))
        rows, cols = polygon(ys, xs, size)
        winding[rows, cols] += 1 if even_odd or area > 0 else -1
    return winding % 2 == 1 if even_odd else winding != 0


def _graph(pixels: set) -> dict:
    """Neighbors of each skeleton pixel; a diagonal counts only when no straight step replaces it."""
    links = {}
    for r, c in pixels:
        near = [(r + dr, c + dc) for dr, dc in ((0, 1), (1, 0), (0, -1), (-1, 0)) if (r + dr, c + dc) in pixels]
        for dr, dc in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            if (r + dr, c + dc) in pixels and (r + dr, c) not in pixels and (r, c + dc) not in pixels:
                near.append((r + dr, c + dc))
        links[r, c] = near
    return links


def _branches(links: dict) -> list[list]:
    """Split the skeleton at its ends and crossings. Loops come back closed."""
    out, used = [], set()

    def walk(a, b):
        path = [a, b]
        used.add((a, b))
        while len(links[b]) == 2 and b != path[0]:
            a, b = b, next(n for n in links[b] if n != a)
            used.add((a, b))
            path.append(b)
        used.add((path[-1], path[-2]))
        return path

    ends = [p for p, near in links.items() if len(near) != 2]
    for start in ends:
        for n in links[start]:
            if (start, n) not in used:
                out.append(walk(start, n))
    seen = {p for path in out for p in path}
    for p in links:
        if p not in seen and links[p]:
            loop = walk(p, links[p][0])
            seen.update(loop)
            out.append(loop)
    return out


def trace_skeleton(skeleton: np.ndarray, depth: np.ndarray) -> list[list]:
    """Pixel paths along a skeleton; `depth` is each pixel's distance to the shape's edge."""
    pixels = set(zip(*(a.tolist() for a in np.nonzero(skeleton))))
    links = _graph(pixels)
    # Thinning leaves whiskers that run into corners. They are short and end in a point; a real
    # stroke, like the short bar of a bold t, is still wide at its tip.
    for path in _branches(links):
        a, b = path[0], path[-1]
        if len(links[a]) > 1:
            a, b, path = b, a, path[::-1]
        if len(links[a]) != 1 or len(links[b]) < 3:
            continue
        if math.dist(a, b) + depth[a] < WHISKER_REACH * depth[b] and depth[a] < WHISKER_TIP * depth[b]:
            pixels -= set(path[:-1])
    return _join(_branches(_graph(pixels)))


def _join(paths: list[list]) -> list[list]:
    """Where branches meet, run the straightest pair together so the pen lifts less often."""

    def heading(path):  # away from path[0], over a few pixels to see past the jagged start
        a, b = path[0], path[min(6, len(path) - 1)]
        d = math.dist(a, b) or 1.0
        return (b[0] - a[0]) / d, (b[1] - a[1]) / d

    ends: dict = {}
    for i, p in enumerate(paths):
        if p[0] != p[-1]:
            ends.setdefault(p[0], []).append(((i, 0), heading(p)))
            ends.setdefault(p[-1], []).append(((i, 1), heading(p[::-1])))
    pairs = []
    for meeting in ends.values():
        for k, (e, (r1, c1)) in enumerate(meeting):
            for f, (r2, c2) in meeting[k + 1 :]:
                turn = r1 * r2 + c1 * c2
                if turn < STRAIGHT_THROUGH and e[0] != f[0]:
                    pairs.append((turn, e, f))
    partner: dict = {}
    for _, e, f in sorted(pairs):
        if e not in partner and f not in partner:
            partner[e], partner[f] = f, e

    out, used = [], set()

    def run(i, side):
        """From this end of path i through every path joined to its other end."""
        whole = []
        while i not in used:
            used.add(i)
            p = paths[i] if side == 0 else paths[i][::-1]
            whole += p[1:] if whole else p
            following = partner.get((i, 1 - side))
            if following is None:
                break
            i, side = following
        return whole

    for i in range(len(paths)):  # first those with a loose end, then rings
        for side in (0, 1):
            if i not in used and (i, side) not in partner:
                out.append(run(i, side))
    for i in range(len(paths)):
        if i not in used:
            out.append(run(i, 0))
    return out
