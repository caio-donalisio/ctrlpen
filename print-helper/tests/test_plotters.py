import json

from pen_printer.plotters import Plotter, PlotterList, load_plotters


def test_bad_plotter_skipped(tmp_path, caplog):
    path = tmp_path / "plotters.json"
    good = {"id": "ax4", "name": "AX4 Plotter", "preset": "ax4"}
    path.write_text(json.dumps([good, {**good, "id": "../x"}, good, {"id": "b"}, "junk"]), "utf-8")
    assert load_plotters(path) == [Plotter("ax4", "AX4 Plotter", "ax4")]
    assert len(caplog.records) == 4


def test_missing_or_broken_list_is_empty(tmp_path):
    assert load_plotters(tmp_path / "none.json") == []
    (tmp_path / "bad.json").write_text("{", "utf-8")
    assert load_plotters(tmp_path / "bad.json") == []


def test_list_is_read_again_only_when_it_changes(tmp_path, caplog):
    path = tmp_path / "plotters.json"
    path.write_text('["junk"]', "utf-8")
    read = PlotterList(path)
    assert read() == read() == []
    assert len(caplog.records) == 1  # not one warning per poll
    path.write_text(json.dumps([{"id": "a", "name": "A", "preset": "p"}]), "utf-8")
    assert read() == [Plotter("a", "A", "p")]
