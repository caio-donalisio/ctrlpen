import math

from pen_printer.centerline import centerline


def circle(r, n=64, reverse=False):
    pts = [(10 + r * math.cos(2 * math.pi * i / n), 10 + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    return pts[::-1] if reverse else pts


def rect(x, y, w, h):
    return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]


def length(stroke):
    return sum(math.dist(a, b) for a, b in zip(stroke, stroke[1:]))


def test_bar_becomes_one_line():
    strokes = centerline([rect(5, 5, 20, 0.3)], even_odd=False)
    assert len(strokes) == 1
    assert 19 <= length(strokes[0]) <= 20.1
    assert all(abs(y - 5.15) < 0.05 for _, y in strokes[0])


def test_ring_stays_closed():
    strokes = centerline([circle(5.2), circle(4.8, reverse=True)], even_odd=False)
    assert len(strokes) == 1
    assert strokes[0][0] == strokes[0][-1]
    assert all(abs(math.dist(p, (10, 10)) - 5) < 0.1 for p in strokes[0])


def test_even_odd_ring_has_the_same_hole():
    # Same direction twice: only the even-odd rule leaves a hole here.
    assert centerline([circle(5.2), circle(4.8)], even_odd=True) is not None
    assert centerline([circle(5.2), circle(4.8)], even_odd=False) is None


def test_dot_leaves_a_mark():
    strokes = centerline([circle(0.2)], even_odd=False)
    assert len(strokes) == 1
    assert strokes[0][0] != strokes[0][-1]
    assert all(math.dist(p, (10, 10)) < 0.2 for p in strokes[0])


def test_thick_shape_is_not_centerlined():
    assert centerline([rect(0, 0, 10, 10)], even_odd=False) is None


def test_plus_is_drawn_as_two_strokes():
    # Going straight through the crossing saves two pen lifts.
    plus = [(4.8, 0), (5.2, 0), (5.2, 4.8), (10, 4.8), (10, 5.2), (5.2, 5.2),
            (5.2, 10), (4.8, 10), (4.8, 5.2), (0, 5.2), (0, 4.8), (4.8, 4.8)]  # fmt: skip
    strokes = centerline([plus], even_odd=False)
    assert len(strokes) == 2
    assert all(length(s) > 9 for s in strokes)


def test_bold_t_keeps_its_crossbar():
    # Without the bar it would read as an l. Proportions of an 11 pt bold sans t, whose bar
    # sticks out by less than the stem is thick.
    t = [(0.27, 0), (1.03, 0), (1.03, 0.75), (1.3, 0.75), (1.3, 1.25), (1.03, 1.25),
         (1.03, 3.6), (0.27, 3.6), (0.27, 1.25), (0, 1.25), (0, 0.75), (0.27, 0.75)]  # fmt: skip
    xs = [x for s in centerline([t], even_odd=False) for x, _ in s]
    assert min(xs) < 0.3 and max(xs) > 1.0


def test_square_ends_grow_no_whiskers():
    # An L, so it isn't taken for a simple bar.
    ell = [(0, 0), (0.8, 0), (0.8, 5.2), (6, 5.2), (6, 6), (0, 6)]
    assert len(centerline([ell], even_odd=False)) == 1


def test_hairline_is_kept():
    strokes = centerline([rect(0, 0, 100, 0.01)], even_odd=False)
    assert len(strokes) == 1 and length(strokes[0]) > 99


def test_huge_shape_is_refused_before_it_is_drawn():
    huge = [(0, 0), (1e5, 1), (1e5, 1e5), (0, 1e5 - 1)]
    assert centerline([huge], even_odd=False) is None
