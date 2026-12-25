import sys

import pytest

from pen_printer import __main__ as helper


class Stop(BaseException):
    pass


@pytest.fixture
def start(tmp_path, monkeypatch):
    """Run the helper up to its first look for prints; returns the addresses it opened."""
    monkeypatch.setenv("ProgramFiles(x86)", str(tmp_path))
    edge = tmp_path / helper.BROWSERS[0][1]
    edge.parent.mkdir(parents=True, exist_ok=True)
    edge.touch()
    opened = []
    monkeypatch.setattr(helper.subprocess, "Popen", lambda args: opened.append(args[1]))

    class Server:
        def serve_forever(self):
            pass

    def sleep(_):
        raise Stop

    monkeypatch.setattr(helper.time, "sleep", sleep)

    monkeypatch.setattr(helper, "WINDOWS", True)

    def run(*args, running=False):
        def make_server(*_):
            if running:
                raise OSError("in use")
            return Server()

        monkeypatch.setattr(helper, "make_server", make_server)
        monkeypatch.setattr(sys, "argv", ["pen_printer", "--home", str(tmp_path / "home"), "--spool", str(tmp_path / "spool"), *args])
        try:
            return helper.main(), opened
        except Stop:
            return "waiting", opened

    return run


APP = "http://127.0.0.1:8737/"


def test_starting_with_windows_opens_nothing(start):
    assert start() == ("waiting", [])


def test_the_shortcut_opens_the_app_of_a_running_helper(start):
    assert start("--open", running=True) == (0, [APP])


def test_the_shortcut_starts_a_helper_that_is_not_running(start):
    assert start("--open") == ("waiting", [APP])


def test_a_second_copy_still_reports_that_the_port_is_taken(start):
    assert start(running=True) == (1, [])


def test_a_print_opens_its_own_job(start):
    start("--open", running=True)
    helper.open_app("job")
    assert start(running=True)[1] == [APP, APP + "?print=job"]


def test_linux_browsers_are_found_by_name(monkeypatch):
    monkeypatch.setattr(helper, "WINDOWS", False)
    monkeypatch.setattr(helper.shutil, "which", lambda name: f"/usr/bin/{name}" if name == "chromium" else None)
    assert str(helper.find_browser()) == "/usr/bin/chromium"


def test_a_received_print_is_converted_and_opened(start, monkeypatch, tmp_path):
    def make_server(app, jobs, port, printers):
        printers.receive(tmp_path / "source.pdf", "plotter", "letter.odt")

        class Server:
            def serve_forever(self):
                pass

        return Server()

    start()  # sets the stage
    monkeypatch.setattr(helper, "WINDOWS", False)
    monkeypatch.setattr(helper, "make_server", make_server)
    monkeypatch.setattr(helper, "make_job", lambda source, plotter, name: f"{plotter}:{name}")
    opened = []
    monkeypatch.setattr(helper, "open_app", opened.append)
    monkeypatch.setattr(sys, "argv", ["pen_printer", "--home", str(tmp_path / "home")])
    with pytest.raises(Stop):
        helper.main()
    assert opened == ["plotter:letter.odt"]
