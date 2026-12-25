import json

import pytest

from pen_printer import cups


@pytest.fixture
def run(tmp_path, monkeypatch):
    calls, fail = [], []

    def lpadmin(*args):
        calls.append(args)
        if fail:
            raise cups.CupsError("no")

    monkeypatch.setattr(cups, "lpadmin", lpadmin)
    monkeypatch.setattr(cups, "queue_uri", lambda queue: None)
    file = tmp_path / "plotters.json"

    def go(*args):
        code = cups.main(["--home", str(tmp_path), *args])
        return code, json.loads(file.read_text()) if file.exists() else None

    go.calls, go.fail = calls, fail
    return go


def test_adds_a_printer_and_lists_the_plotter(run):
    assert run("add", "--name", "AX4 Plotter", "--preset", "ax4") == (0, [{"id": "ax4-plotter", "name": "AX4 Plotter", "preset": "ax4"}])
    args = " ".join(run.calls[-1])
    assert "-p AX4_Plotter" in args and "ipp://127.0.0.1:8737/ipp/print/ax4-plotter" in args and "-m everywhere" in args
    assert f"-u allow:{cups.getpass.getuser()}" in args  # not for others on the same computer


def test_a_printer_that_was_refused_is_not_listed(run):
    run.fail.append(1)
    assert run("add", "--name", "AX4", "--preset", "ax4") == (1, [])
    assert run.calls[-1] == ("-x", "AX4")  # CUPS keeps half a printer


@pytest.mark.parametrize("name", ["", "-x", "a;b", "a/b", "x" * 61])
def test_names_that_are_not_allowed(run, name):
    assert run("add", f"--name={name}", "--preset", "ax4")[0] == 1 and run.calls == []


def test_a_printer_of_someone_else_is_left_alone(run, monkeypatch):
    monkeypatch.setattr(cups, "queue_uri", lambda queue: "usb://HP/LaserJet")
    assert run("add", "--name", "Office", "--preset", "ax4")[0] == 1 and run.calls == []


def test_a_name_without_plain_letters(run):
    assert run("add", "--name", "Плоттер", "--preset", "ax4")[1][0]["id"] == "plotter"


def test_removes_one_or_all(run, monkeypatch):
    for name in ("One", "Two", "Three"):
        run("add", "--name", name, "--preset", "ax4")
    monkeypatch.setattr(cups, "queue_uri", lambda queue: f"ipp://127.0.0.1:8737/ipp/print/{queue.lower()}")
    assert [p["name"] for p in run("remove", "--name", "One")[1]] == ["Two", "Three"]
    assert run.calls[-1] == ("-x", "One")
    assert run("remove-all") == (0, [])


def test_removing_never_touches_a_printer_that_took_the_name(run, monkeypatch):
    run("add", "--name", "One", "--preset", "ax4")
    before = len(run.calls)
    monkeypatch.setattr(cups, "queue_uri", lambda queue: "usb://HP/LaserJet")
    assert run("remove", "--name", "One") == (0, []) and len(run.calls) == before
