import math

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from pen_printer.lineart import is_line_art, trace

PX = 16  # per mm


def sheet(draw, w=80, h=30, paper=255):
    """A scan of w x h mm. Drawn large and shrunk, so edges are soft as in a real one."""
    im = Image.new("L", (w * PX * 2, h * PX * 2), paper)
    draw(ImageDraw.Draw(im), PX * 2)
    return im.resize((w * PX, h * PX), Image.LANCZOS)


def staff(d, k):
    for i in range(5):
        d.rectangle([5 * k, (10 + 2 * i) * k, 75 * k, (10.15 + 2 * i) * k], fill=0)
    d.rectangle([40 * k, 10 * k, 40.2 * k, 18.1 * k], fill=0)
    d.ellipse([20 * k, 13.2 * k, 21.8 * k, 14.8 * k], fill=0)


def length(s):
    return sum(math.dist(a, b) for a, b in zip(s, s[1:]))


def test_music_is_line_art_and_photos_are_not():
    assert is_line_art(sheet(staff))
    assert is_line_art(sheet(staff, paper=225))  # greyish scan
    gradient = Image.fromarray(np.tile(np.linspace(0, 255, 800).astype(np.uint8), (400, 1)))
    assert not is_line_art(gradient)
    noise = Image.effect_noise((800, 400), 90).filter(ImageFilter.GaussianBlur(8))
    assert not is_line_art(noise)
    assert not is_line_art(Image.new("L", (400, 400), 90))


def test_a_drawing_with_a_photo_in_it_is_not_line_art():
    im = sheet(staff)
    im.paste(Image.fromarray(np.tile(np.linspace(60, 200, 400).astype(np.uint8), (300, 1))), (700, 60))
    assert not is_line_art(im)


def test_staff_lines_are_whole_and_in_place():
    strokes = trace(sheet(staff), 80, 30)
    for i in range(5):
        y = 10.075 + 2 * i
        on_line = [s for s in strokes if all(abs(p[1] - y) < 0.2 for p in s)]
        assert sum(map(length, on_line)) > 66  # 70 mm less the notehead
        assert len(on_line) <= 3


def test_notehead_is_filled():
    strokes = trace(sheet(staff), 80, 30)
    head = [s for s in strokes if all(19.9 < x < 21.9 and 13.1 < y < 14.9 for x, y in s)]
    # Every spot inside is within half a pen line of some stroke.
    dense = [
        (a[0] + (b[0] - a[0]) * t / 9, a[1] + (b[1] - a[1]) * t / 9)
        for s in head
        for a, b in zip(s, s[1:])
        for t in range(10)
    ]
    for x, y in ((20.9, 14), (20.4, 14), (21.4, 14), (20.9, 13.6), (20.9, 14.4)):
        assert min(math.dist((x, y), p) for p in dense) < 0.3


def test_specks_are_left_out():
    def dusty(d, k):
        staff(d, k)
        d.point([(10 * k, 5 * k)], fill=0)

    assert all(p[1] > 9 for s in trace(sheet(dusty), 80, 30) for p in s)


def reaches(strokes, x, y, within):
    return any(
        math.dist((x, y), (a[0] + (b[0] - a[0]) * t / 20, a[1] + (b[1] - a[1]) * t / 20)) < within
        for s in strokes
        for a, b in zip(s, s[1:])
        for t in range(21)
    )


def test_thin_join_between_two_solid_parts_is_kept():
    def letter(d, k):  # an H: two heavy stems and a hairline between them
        d.rectangle([20 * k, 10 * k, 21.2 * k, 15 * k], fill=0)
        d.rectangle([21.6 * k, 10 * k, 22.8 * k, 15 * k], fill=0)
        d.rectangle([21.2 * k, 12.4 * k, 21.6 * k, 12.6 * k], fill=0)

    assert reaches(trace(sheet(letter), 80, 30), 21.4, 12.5, 0.1)


def test_solid_part_has_no_hollow_middle():
    def bar(d, k):
        d.rectangle([20 * k, 10 * k, 30 * k, 11 * k], fill=0)

    assert reaches(trace(sheet(bar), 80, 30), 25, 10.5, 0.12)
