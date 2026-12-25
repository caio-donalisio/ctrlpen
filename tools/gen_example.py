"""Draw public/example.kgz, the page that `?example` opens, with the app itself.

    npm run build && npx vite preview --port 4173
    uv run --no-project --with playwright python tools/gen_example.py [url] [chromium]
"""

import io
import json
import math
import sys
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:4173/"
CHROMIUM = sys.argv[2] if len(sys.argv) > 2 else None
OUT = Path(__file__).parent.parent / "public" / "example.kgz"

SCALE = 1.6  # the drawing is laid out on 143 x 110 mm
PENS = [("Blue", "#1f3fae"), ("Green", "#0b7a35"), ("Red", "#cc1a1a")]
BLUE, GREEN, RED = range(3)


def node(x, y, into=(0, 0), out=(0, 0)):
    keys = ("x", "y", "hinX", "hinY", "houtX", "houtY")
    return dict(zip(keys, (round(v * SCALE, 2) for v in (x, y, *into, *out))))


def petal(x, y, angle, length, width):
    c, s = math.cos(angle), math.sin(angle)

    def turn(px, py):
        return px * c - py * s, px * s + py * c

    tip = turn(length, 0)
    return {
        "closed": True,
        "nodes": [
            node(x, y, turn(length * 0.45, width), turn(length * 0.45, -width)),
            node(x + tip[0], y + tip[1], turn(-length * 0.1, -width * 0.9), turn(-length * 0.1, width * 0.9)),
        ],
    }


def flower(x, y, radius, petals):
    """A ring of petals, and a shorter ring between them."""
    return [
        petal(x, y, 2 * math.pi * i / petals + ring * math.pi / petals, radius * (1 - 0.32 * ring), radius * 0.42)
        for ring in (0, 1)
        for i in range(petals)
    ]


def leaf(x, y, degrees, length):
    a = math.radians(degrees)
    vein = [node(x, y), node(x + length * 0.85 * math.cos(a), y + length * 0.85 * math.sin(a))]
    return [petal(x, y, a, length, length * 0.3), {"closed": False, "nodes": vein}]


def stem(x0, y0, x1, y1, bend):
    dy = y1 - y0
    return {"closed": False, "nodes": [node(x0, y0, out=(bend, dy * 0.5)), node(x1, y1, into=(0, -dy * 0.3))]}


def bar(x, height, width=9, floor=94):
    corners = [(x, floor), (x, floor - height), (x + width, floor - height), (x + width, floor)]
    return {"closed": True, "nodes": [node(*c) for c in corners]}


HATCH = {"pattern": "lines", "spacing": 1.5, "angle": 45, "stroke": True}
ELEMENTS = [
    ("text", "Title", BLUE, {"text": "Hello, paper!", "font": "scripts", "size": 20 * SCALE}, (12, 6)),
    ("path", "Stems and leaves", GREEN,
     {"contours": [stem(37, 52, 48, 94, 2), stem(66, 46, 51, 94, -2), *leaf(44, 79, 200, 14), *leaf(56, 74, -22, 14)]}, (0, 0)),
    ("path", "Flowers", RED, {"contours": flower(37, 52, 17, 8) + flower(66, 46, 12, 7)}, (0, 0)),
    ("path", "Bars", BLUE, {"contours": [bar(88, 16), bar(101, 27), bar(114, 42)], "hatch": HATCH}, (0, 0)),
]

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROMIUM)
    page = browser.new_page()
    page.goto(URL)
    page.wait_for_function("window.kurvengefahr")
    bed = page.evaluate("window.kurvengefahr.getDocument().document.profile.bed")
    left, top = (bed["width"] - 143 * SCALE) / 2, (bed["height"] - 110 * SCALE) / 2
    for kind, _, _, params, (x, y) in ELEMENTS:
        at = {"x": round(left + x * SCALE, 2), "y": round(top + y * SCALE, 2)}
        page.evaluate("([t, p, at]) => window.kurvengefahr.addElement(t, p, at)", [kind, params, at])
    page.evaluate("window.kurvengefahr.selectElements([])")
    file = page.evaluate("window.kurvengefahr.getDocument()")
    browser.close()

doc = file["document"]
doc["name"] = "Hello, paper"
doc["profile"]["pens"] = [{"id": i, "name": n, "color": c} for i, (n, c) in enumerate(PENS)]
for element, (_, name, pen, _, _) in zip(doc["elements"], ELEMENTS, strict=True):
    element.update(name=name, pen=pen)

data = io.BytesIO()
with zipfile.ZipFile(data, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr(zipfile.ZipInfo("document.json"), json.dumps(file, separators=(",", ":")), zipfile.ZIP_DEFLATED)
OUT.write_bytes(data.getvalue())
print(f"{OUT}: {len(data.getvalue())} bytes, bed {bed['width']} x {bed['height']} mm")
