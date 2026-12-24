import io
import math

import pytest
from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from pen_printer.convert import clean_text, convert_pdf

MM = 72 / 25.4
H = 297.0


@pytest.fixture
def page(tmp_path):
    """Draw on an A4 page in mm (origin at the bottom left) and convert it."""

    def make(draw):
        path = tmp_path / "t.pdf"
        c = canvas.Canvas(str(path), pagesize=(210 * MM, H * MM))
        c.scale(MM, MM)
        c.setLineWidth(0.2)
        draw(c)
        c.save()
        (result,) = convert_pdf(path)
        return result

    return make


def of_type(page, kind):
    return [e for e in page.elements if e["type"] == kind]


def words(x, y, text, size=12):
    def draw(c):
        c.setFont("Helvetica", size / MM)
        c.drawString(x, H - y, text)

    return draw


def test_page_size_and_group(page):
    p = page(words(20, 30, "Hi"))
    assert (p.width_mm, p.height_mm) == pytest.approx((210, 297), abs=0.1)
    group = p.elements[-1]
    assert group["type"] == "group" and group["name"] == "Page"
    assert all(e["parent"] == group["id"] for e in p.elements[:-1])


def test_text_position(page):
    (e,) = of_type(page(words(20, 30, "Hello")), "text")
    size = 12 * 0.3528 * 1.09
    assert e["transform"]["x"] == pytest.approx(20, abs=0.2)
    assert e["params"]["size"] == pytest.approx(size, abs=0.05)
    assert e["transform"]["y"] == pytest.approx(30 - size * 22 / 32, abs=0.3)
    assert e["params"]["mode"] == "single"
    width = canvas.Canvas(io.BytesIO()).stringWidth("Hello", "Helvetica", 12) / MM
    assert e["params"]["fitWidth"] == pytest.approx(width, abs=0.5)


def test_columns_split(page):
    def draw(c):
        words(20, 30, "Left")(c)
        words(70, 30, "Right")(c)

    assert [e["params"]["text"] for e in of_type(page(draw), "text")] == ["Left", "Right"]


def test_rotated_text(page):
    def draw(c):
        c.translate(50, 100)
        c.rotate(90)
        c.setFont("Helvetica", 4)
        c.drawString(0, 0, "Up")

    (e,) = of_type(page(draw), "text")
    assert e["transform"]["rotation"] == pytest.approx(-90)
    # Reading upwards, the letters' tops point left of the baseline.
    assert e["transform"]["x"] < 50 and e["transform"]["y"] == pytest.approx(H - 100, abs=0.2)
    assert e["params"]["size"] == pytest.approx(4 * 1.09, abs=0.05)


def test_accents_survive(page):
    (e,) = of_type(page(words(20, 30, "Ação ofício")), "text")
    assert e["params"]["text"] == "Ação ofício"


def test_unsupported_reported(page):
    p = page(words(20, 30, "10 € net"))
    assert "€" not in of_type(p, "text")[0]["params"]["text"]
    assert any("€" in w for w in p.warnings)


def test_clean_text():
    assert clean_text("o\ufb01cio\u2026") == ("oficio...", set(), False)
    assert clean_text("a漢b") == ("a b", {"漢"}, False)
    assert clean_text("a(cid:12)\ufffd")[2] is True


def test_white_text_reported(page):
    def draw(c):
        c.setFillGray(1)
        words(20, 30, "Ghost")(c)

    p = page(draw)
    assert not of_type(p, "text")
    assert any("White text" in w for w in p.warnings)


def test_line_and_curve(page):
    def draw(c):
        c.line(10, 10, 60, 10)
        c.bezier(10, 50, 20, 80, 40, 80, 50, 50)

    line, curve = of_type(page(draw), "path")
    ((contour,), (bend,)) = line["params"]["contours"], curve["params"]["contours"]
    assert not contour["closed"] and len(contour["nodes"]) == 2
    assert contour["nodes"][0]["y"] == pytest.approx(H - 10, abs=0.05)
    assert bend["nodes"][0]["houtX"] == pytest.approx(10, abs=0.05)
    assert bend["nodes"][0]["houtY"] == pytest.approx(-30, abs=0.05)


def test_white_fill_ignored(page):
    def draw(c):
        c.setFillGray(1)
        c.rect(0, 0, 210, 297, stroke=0, fill=1)

    assert page(draw).elements == []


def test_gray_fill_sparse(page):
    def draw(c):
        c.setFillGray(0.85)
        c.rect(10, 10, 40, 40, stroke=0, fill=1)
        c.setFillGray(0)
        c.rect(60, 10, 40, 40, stroke=0, fill=1)

    gray, black = (e["params"]["hatch"] for e in of_type(page(draw), "path"))
    assert gray["pattern"] == black["pattern"] == "lines"
    assert gray["spacing"] > 2 * black["spacing"]
    assert gray["stroke"] is False


def outlined_letters(c, count):
    """An 'L' as a filled shape, the way browsers print letters."""
    for i in range(count):
        p = c.beginPath()
        x, y = 20 + i * 3, 200
        p.moveTo(x, y)
        for dx, dy in ((1.6, 0), (1.6, 0.3), (0.3, 0.3), (0.3, 2.5), (0, 2.5)):
            p.lineTo(x + dx, y + dy)
        p.close()
        c.drawPath(p, stroke=0, fill=1)


def ink(e):
    total = 0
    for c in e["params"]["contours"]:
        n = [(k["x"], k["y"]) for k in c["nodes"]]
        total += sum(math.dist(a, b) for a, b in zip(n, n[1:]))
    return total


def test_outlined_letters(page):
    (e,) = of_type(page(lambda c: outlined_letters(c, 1)), "path")
    assert e["params"]["hatch"]["pattern"] == "none"
    half_outline = (1.6 + 0.3 + 1.3 + 2.2 + 0.3 + 2.5) / 2
    assert ink(e) == pytest.approx(half_outline, rel=0.4)


def test_letters_of_a_line_share_an_element(page):
    assert len(of_type(page(lambda c: outlined_letters(c, 20)), "path")) == 1


def photo(w, h, color=(90, 90, 90)):
    return ImageReader(Image.new("RGB", (w, h), color))


def test_image_strips_merge(page):
    def draw(c):
        for i in range(3):
            c.drawImage(photo(80, 20), 20, 100 + i * 20, 80, 20)

    p = page(draw)
    (e,) = of_type(p, "raster")
    assert e["params"]["method"] == "hatch"
    assert e["params"]["targetWidthMm"] == pytest.approx(80, abs=0.5)
    assert e["params"]["targetHeightMm"] == pytest.approx(60, abs=0.5)
    assert e["transform"]["x"] == pytest.approx(20, abs=0.2)
    assert e["transform"]["y"] == pytest.approx(H - 160, abs=0.2)
    assert p.images[e["params"]["imageId"]].startswith(b"\x89PNG")


def test_tiny_image_reported(page):
    p = page(lambda c: c.drawImage(photo(5, 5), 20, 100, 1, 1))
    assert not of_type(p, "raster") and any("small image" in w for w in p.warnings)


def test_shapes_off_the_page_are_dropped(page):
    def draw(c):
        c.rect(500, 500, 40, 40, stroke=0, fill=1)
        c.rect(10, 10, 40, 40, stroke=0, fill=1)

    assert len(of_type(page(draw), "path")) == 1


def test_colors_are_kept(page):
    def draw(c):
        c.setFont("Helvetica", 5)
        c.setFillColorRGB(1, 0, 0)
        c.drawString(20, 200, "Red")
        c.setFillColorRGB(0, 0, 0)
        c.drawString(120, 200, "Black")
        c.setStrokeColorRGB(0, 0, 1)
        c.line(20, 150, 100, 150)
        c.setFillColorCMYK(1, 0, 1, 0)
        c.rect(20, 30, 60, 60, stroke=0, fill=1)

    p = page(draw)
    assert {e["params"]["text"]: e["ink"] for e in of_type(p, "text")} == {"Red": "#ff0000", "Black": "#000000"}
    inks = [e["ink"] for e in of_type(p, "path")]
    assert inks[0] == "#0000ff"
    red, green, blue = (int(inks[1][i : i + 2], 16) for i in (1, 3, 5))
    assert green > 100 and red < 60 and blue < 110


def test_words_of_different_colors_split(page):
    def draw(c):
        t = c.beginText(20, 200)
        t.setFont("Helvetica", 5)
        t.setFillColorRGB(0, 0, 0)
        t.textOut("one ")
        t.setFillColorRGB(1, 0, 0)
        t.textOut("two")
        c.drawText(t)

    assert [(e["params"]["text"], e["ink"]) for e in of_type(page(draw), "text")] == [("one", "#000000"), ("two", "#ff0000")]


def test_transparent_color_is_the_color_seen(page):
    def draw(c):
        c.setFillColorRGB(1, 0, 0, alpha=0.5)
        c.rect(20, 30, 60, 60, stroke=0, fill=1)

    ink = of_type(page(draw), "path")[0]["ink"]
    assert ink[:3] == "#ff" and 0x7D <= int(ink[3:5], 16) <= 0x82


def test_scanned_drawing_is_traced(page):
    im = Image.new("RGB", (1600, 800), "white")
    for y in range(200, 401, 50):
        im.paste((0, 0, 0), (100, y, 1500, y + 3))
    p = page(lambda c: c.drawImage(ImageReader(im), 10, 100, 160, 80))
    assert not of_type(p, "raster") and not p.images
    (e,) = of_type(p, "path")
    assert e["name"] == "Scanned drawing"
    assert ink(e) == pytest.approx(5 * 140, rel=0.02)
