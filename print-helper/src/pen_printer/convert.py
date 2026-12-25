"""Convert a printed PDF page into Kurvengefahr elements. All output is in mm, y down."""

import ctypes
import io
import math
import re
import unicodedata
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field
from importlib.resources import files
from pathlib import Path

import pdfplumber
import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_c

from .centerline import centerline
from .kgz import element
from .lineart import is_line_art, trace

MM = 25.4 / 72
HERSHEY_SIZE = 1.09
"""The plotter font's capitals are lower for the same nominal size; this evens them out."""
HERSHEY_BASELINE = 22 / 32
"""Baseline below the text element's top, per unit of size (see crate/src/text.rs)."""
WHITE = 0.95
IMAGE_DPI = 200
SCAN_DPI = 300
MIN_IMAGE_MM = 2.0
TEXT_LINE_MM = 15.0

SUPPORTED = set(files(__package__).joinpath("supported_chars.txt").read_text("utf-8").rstrip("\n"))
UNREADABLE = re.compile(r"\(cid:\d+\)|\ufffd|[\ue000-\uf8ff]")

Point = tuple[float, float]


@dataclass
class Page:
    width_mm: float
    height_mm: float
    elements: list[dict]
    images: dict[str, bytes]
    warnings: list[str] = field(default_factory=list)


def convert_pdf(path: Path, on_page: Callable[[int, int], None] = lambda *_: None) -> list[Page]:
    """`on_page` hears the number of each page before it is converted, and how many there are."""
    pages = []
    drawing = pdfium.PdfDocument(path)
    try:
        with pdfplumber.open(path) as text:
            for number, (plumber, page) in enumerate(zip(text.pages, drawing), 1):
                on_page(number, len(drawing))
                pages.append(_convert_page(plumber, page, number))
                plumber.close()
    finally:
        drawing.close()
    return pages


def _convert_page(plumber, page, number: int) -> Page:
    width, height = page.get_size()
    warnings: list[str] = []
    images: dict[str, bytes] = {}
    members = [
        *_images(plumber, page, images, warnings, number),
        *_paths(page, width, height),
        *_text(plumber.chars, height, warnings, number),
    ]
    if members:
        group = element("group", {}, name="Page")
        for member in members:
            member["parent"] = group["id"]
        members.append(group)
    return Page(width * MM, height * MM, members, images, warnings)


# ---- text ---------------------------------------------------------------------------------------


def clean_text(text: str) -> tuple[str, set[str], bool]:
    """The text as the plotter font can draw it, the characters it can't, and whether any part of it
    had no usable characters at all."""
    unreadable = bool(UNREADABLE.search(text))
    out, missing = [], set()
    for c in UNREADABLE.sub(" ", text):
        if c not in SUPPORTED:
            wide = unicodedata.normalize("NFKC", c)  # ligatures and the ellipsis
            if len(wide) > 1 and set(wide) <= SUPPORTED:
                c = wide
            else:
                if not c.isspace():
                    missing.add(c)
                c = " "
        out.append(c)
    return "".join(out), missing, unreadable


Rgb = tuple[float, float, float]


def _rgb(color) -> Rgb:
    """A PDF gray, RGB or CMYK color as red, green and blue from 0 to 1."""
    if color is None:
        return (0, 0, 0)
    parts = [float(v) for v in (color if isinstance(color, (list, tuple)) else [color]) if isinstance(v, (int, float))]
    if len(parts) == 1:
        parts *= 3
    elif len(parts) == 4:
        c, m, y, k = parts
        parts = [(1 - v) * (1 - k) for v in (c, m, y)]
    return tuple(parts) if len(parts) == 3 else (0, 0, 0)


def _luminance(color: Rgb) -> float:
    """0 = black, 1 = white."""
    return 0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]


def _hex(color: Rgb) -> str:
    return "#" + "".join(f"{round(255 * min(1, max(0, v))):02x}" for v in color)


@dataclass
class _Run:
    x: float  # start of the baseline, PDF points, y down
    y: float
    angle: float
    size: float
    bold: bool
    ink: str
    end: float = 0.0  # along the baseline
    ink_end: float = 0.0
    text: str = ""


def _text(chars: list[dict], height: float, warnings: list[str], number: int) -> list[dict]:
    runs: list[_Run] = []
    white = False
    for ch in chars:
        a, b, c, d, e, f = ch["matrix"]
        zoom = math.hypot(a, b)
        if zoom == 0:
            continue
        color = _rgb(ch.get("non_stroking_color"))
        if _luminance(color) > WHITE:
            white = white or not ch["text"].isspace()
            continue
        angle = -math.atan2(b, a)
        advance = ch["adv"] * zoom
        sin, cos = abs(math.sin(angle)), abs(math.cos(angle))
        size = (ch["height"] - advance * sin) / cos if cos > 0.7 else (ch["width"] - advance * cos) / sin
        x, y = e, height - f
        bold = "bold" in ch["fontname"].lower() or "black" in ch["fontname"].lower()
        ink = _hex(color)
        run = runs[-1] if runs else None
        # A space takes the color of the word before it.
        same = run and run.bold == bold and (run.ink == ink or ch["text"].isspace())
        if same and abs(run.angle - angle) < 0.01 and abs(run.size - size) < 0.05 * size:
            dx, dy = x - run.x, y - run.y
            along = dx * math.cos(angle) + dy * math.sin(angle)
            across = -dx * math.sin(angle) + dy * math.cos(angle)
            gap = along - run.end
            if abs(across) < 0.1 * size and -0.5 * size < gap < size:
                if gap > 0.2 * size and not run.text.endswith(" ") and not ch["text"].isspace():
                    run.text += " "
                run.text += ch["text"]
                run.end = along + advance
                if not ch["text"].isspace():
                    run.ink_end = run.end
                continue
        if not ch["text"].isspace():
            runs.append(_Run(x, y, angle, size, bold, ink, advance, advance, ch["text"]))

    out, missing, unreadable = [], set(), False
    for run in runs:
        text, bad, lost = clean_text(run.text)
        missing |= bad
        unreadable |= lost
        text = text.rstrip()
        if not text.strip():
            continue
        size = run.size * MM * HERSHEY_SIZE
        up = size * HERSHEY_BASELINE
        params = {
            "text": text,
            "mode": "single",
            "font": "futuram" if run.bold else "futural",
            "size": size,
            "fitWidth": run.ink_end * MM,
        }
        x = run.x * MM + up * math.sin(run.angle)
        y = run.y * MM - up * math.cos(run.angle)
        out.append(element("text", params, x=x, y=y, rotation=math.degrees(run.angle), ink=run.ink))
    if missing:
        warnings.append(f"Page {number}: these characters can't be drawn yet: {' '.join(sorted(missing))}")
    if unreadable:
        warnings.append(f"Some text could not be read on page {number}")
    if white:
        warnings.append(f"White text was left out on page {number}")
    return out


# ---- lines and shapes ---------------------------------------------------------------------------


@dataclass
class _Contour:
    points: list[Point]
    handles: list[list[Point]]  # [in, out] per point, relative
    closed: bool = False


def _paths(page, width: float, height: float) -> list[dict]:
    out: list[dict] = []
    borders: dict[str, list[dict]] = {}
    line: dict | None = None  # the text line being collected, with its vertical extent and color
    for obj in page.get_objects(filter=[pdfium_c.FPDF_PAGEOBJ_PATH], max_depth=15):
        contours = _contours(obj, height)
        xs, ys = ([p[i] for c in contours for p in c.points] for i in (0, 1))
        on_page = xs and max(xs) >= 0 and max(ys) >= 0 and min(xs) <= width * MM and min(ys) <= height * MM
        if not on_page:
            continue
        fill_mode, stroked = ctypes.c_int(), ctypes.c_int()
        pdfium_c.FPDFPath_GetDrawMode(obj.raw, fill_mode, stroked)
        fill = _color(pdfium_c.FPDFPageObj_GetFillColor, obj) if fill_mode.value else None
        stroke = _color(pdfium_c.FPDFPageObj_GetStrokeColor, obj) if stroked.value else None
        filled = fill is not None and _luminance(fill) <= WHITE
        outlined = stroke is not None and _luminance(stroke) <= WHITE
        ink = _hex(fill if filled else stroke or (0, 0, 0))
        if filled and not outlined:
            flat = [_flatten(c) for c in contours]
            strokes = centerline(flat, fill_mode.value == pdfium_c.FPDF_FILLMODE_ALTERNATE)
            if strokes is not None:
                drawn = [_polyline(s) for s in strokes]
                ys = [p[1] for c in flat for p in c]
                top, bottom = min(ys), max(ys)
                if len(contours) == 1 and len(strokes) == 1 and len(strokes[0]) == 2:
                    borders.setdefault(ink, []).extend(drawn)
                elif bottom - top > TEXT_LINE_MM:
                    out.append(_path(drawn, ink=ink))
                elif line and line["ink"] == ink and min(bottom, line["bottom"]) > max(top, line["top"]):
                    line["contours"] += drawn
                    line["top"], line["bottom"] = min(top, line["top"]), max(bottom, line["bottom"])
                else:
                    line = {"top": top, "bottom": bottom, "contours": drawn, "ink": ink}
                    out.append(_path(drawn, name="Text line", ink=ink))
                continue
        if filled or outlined:
            hatch = {"pattern": "none", "stroke": True}
            if filled:
                hatch = {"pattern": "lines", "angle": 45, "spacing": 0.6 + 2.4 * _luminance(fill), "stroke": outlined}
            out.append(_path([_bezier(c) for c in contours], hatch, ink=ink))
    for ink, lines in borders.items():
        out.append(_path(lines, name="Lines", ink=ink))
    return out


def _path(contours: list[dict], hatch: dict | None = None, **extra) -> dict:
    return element("path", {"contours": contours, "hatch": hatch or {"pattern": "none", "stroke": True}}, **extra)


def _node(p: Point, hin: Point = (0, 0), hout: Point = (0, 0)) -> dict:
    return {"x": p[0], "y": p[1], "hinX": hin[0], "hinY": hin[1], "houtX": hout[0], "houtY": hout[1]}


def _polyline(stroke: list[Point]) -> dict:
    closed = len(stroke) > 3 and stroke[0] == stroke[-1]
    return {"nodes": [_node(p) for p in (stroke[:-1] if closed else stroke)], "closed": closed}


def _bezier(c: _Contour) -> dict:
    return {"nodes": [_node(p, *h) for p, h in zip(c.points, c.handles)], "closed": c.closed}


def _color(getter, obj) -> Rgb | None:
    """The color as seen on white paper, or None when fully transparent."""
    r, g, b, a = (ctypes.c_uint(0) for _ in range(4))
    if not getter(obj.raw, r, g, b, a):
        return (0, 0, 0)
    if a.value == 0:
        return None
    opacity = a.value / 255
    return tuple(1 - opacity * (1 - v.value / 255) for v in (r, g, b))


def _contours(obj, height: float) -> list[_Contour]:
    matrix = obj.get_matrix()
    holder = getattr(obj, "container", None)
    while holder is not None:  # objects inside a form are placed by the form's own matrix too
        matrix = matrix.multiply(holder.get_matrix())
        holder = getattr(holder, "container", None)

    def place(x: float, y: float) -> Point:
        px, py = matrix.on_point(x, y)
        return px * MM, (height - py) * MM

    out: list[_Contour] = []
    controls: list[Point] = []
    x, y = ctypes.c_float(), ctypes.c_float()
    for i in range(pdfium_c.FPDFPath_CountSegments(obj.raw)):
        segment = pdfium_c.FPDFPath_GetPathSegment(obj.raw, i)
        pdfium_c.FPDFPathSegment_GetPoint(segment, x, y)
        point = place(x.value, y.value)
        kind = pdfium_c.FPDFPathSegment_GetType(segment)
        if kind == pdfium_c.FPDF_SEGMENT_MOVETO or not out:
            out.append(_Contour([point], [[(0, 0), (0, 0)]]))
            controls = []
        elif kind == pdfium_c.FPDF_SEGMENT_BEZIERTO and len(controls) < 2:
            controls.append(point)
            continue
        else:
            contour = out[-1]
            hin: Point = (0, 0)
            if len(controls) == 2:
                last = contour.points[-1]
                contour.handles[-1][1] = (controls[0][0] - last[0], controls[0][1] - last[1])
                hin = (controls[1][0] - point[0], controls[1][1] - point[1])
            controls = []
            contour.points.append(point)
            contour.handles.append([hin, (0, 0)])
        if pdfium_c.FPDFPathSegment_GetClose(segment):
            out[-1].closed = True
    for c in out:
        if len(c.points) > 2 and math.dist(c.points[0], c.points[-1]) < 1e-3:
            c.closed = True
            c.handles[0][0] = c.handles[-1][0]
            c.points.pop()
            c.handles.pop()
    return [c for c in out if len(c.points) > 1]


def _flatten(c: _Contour) -> list[Point]:
    out = [c.points[0]]
    count = len(c.points)
    for i in range(count if c.closed else count - 1):
        p, q = c.points[i], c.points[(i + 1) % count]
        a, b = c.handles[i][1], c.handles[(i + 1) % count][0]
        if a == b == (0, 0):
            out.append(q)
            continue
        c1, c2 = (p[0] + a[0], p[1] + a[1]), (q[0] + b[0], q[1] + b[1])
        steps = min(48, max(4, int((math.dist(p, c1) + math.dist(c1, c2) + math.dist(c2, q)) * 6)))
        for k in range(1, steps + 1):
            t = k / steps
            w = ((1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3)
            out.append(tuple(sum(m * v[j] for m, v in zip(w, (p, c1, c2, q))) for j in (0, 1)))
    if len(out) > 1 and out[0] == out[-1]:
        out.pop()
    return out


# ---- images -------------------------------------------------------------------------------------


def _images(plumber, page, images: dict[str, bytes], warnings: list[str], number: int) -> list[dict]:
    width, height = page.get_size()
    boxes: list[list[float]] = []
    for im in plumber.images:
        box = [max(0, im["x0"]), max(0, im["top"]), min(width, im["x1"]), min(height, im["bottom"])]
        if box[2] <= box[0] or box[3] <= box[1]:
            continue
        touching = True
        while touching:  # drivers cut one picture into strips; put it back together
            touching = False
            for other in boxes:
                near = 0.5 / MM
                if (
                    box[0] <= other[2] + near
                    and other[0] <= box[2] + near
                    and box[1] <= other[3] + near
                    and other[1] <= box[3] + near
                ):
                    boxes.remove(other)
                    box = [min(box[0], other[0]), min(box[1], other[1]), max(box[2], other[2]), max(box[3], other[3])]
                    touching = True
                    break
        boxes.append(box)

    out, small = [], False
    for x0, top, x1, bottom in boxes:
        w, h = (x1 - x0) * MM, (bottom - top) * MM
        if min(w, h) < MIN_IMAGE_MM:
            small = True
            continue
        crop = (x0, height - bottom, width - x1, top)  # left, bottom, right, top margins
        picture = page.render(scale=IMAGE_DPI / 72, crop=crop).to_pil().convert("RGB")
        if picture.convert("L").getextrema()[0] > 255 * WHITE:
            continue  # blank
        if is_line_art(picture):
            fine = page.render(scale=SCAN_DPI / 72, crop=crop, grayscale=True).to_pil()
            strokes = trace(fine, w, h)
            if strokes:
                drawn = [_polyline([(x + x0 * MM, y + top * MM) for x, y in s]) for s in strokes]
                out.append(_path(drawn, name="Scanned drawing", ink="#000000"))
            continue
        png = io.BytesIO()
        picture.save(png, "PNG")
        image_id = str(uuid.uuid4())
        images[image_id] = png.getvalue()
        params = {
            "imageId": image_id,
            "naturalWidth": picture.width,
            "naturalHeight": picture.height,
            "targetWidthMm": w,
            "targetHeightMm": h,
            "method": "hatch",
            "showUnderlay": False,
        }
        out.append(element("raster", params, x=x0 * MM, y=top * MM))
    if small:
        warnings.append(f"A very small image was left out on page {number}")
    return out
