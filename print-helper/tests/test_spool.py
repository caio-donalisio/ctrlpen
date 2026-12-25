import json
import os
import time

import pytest
from reportlab.pdfgen import canvas

from pen_printer import spool
from pen_printer.plotters import Plotter

AX4 = Plotter("ax4", "AX4 Plotter", "ax4")
BIG = Plotter("big", "Big One", "axidraw-v3-a3")


@pytest.fixture
def dirs(tmp_path):
    for p in (AX4, BIG):
        (tmp_path / "spool" / p.id).mkdir(parents=True)
    (tmp_path / "jobs").mkdir()
    return tmp_path / "spool", tmp_path / "jobs"


def pdf(path, text="Hi", title="My page"):
    c = canvas.Canvas(str(path))
    c.setTitle(title)
    c.drawString(100, 700, text)
    c.save()


def settle(watcher):
    """Two polls: the first notes the size, the second sees it unchanged."""
    return [spool.make_job(*taken) for taken in watcher.poll() + watcher.poll()]


def job_json(jobs, job):
    return json.loads((jobs / job / "job.json").read_text("utf-8"))


def test_incomplete_left_alone(dirs):
    f = dirs[0] / "ax4" / "print.pdf"
    f.write_bytes(b"%PDF-1.7 half")
    assert spool.take_finished(f, dirs[1]) is None and f.exists()


def test_two_quick_prints(dirs):
    f = dirs[0] / "ax4" / "print.pdf"
    f.write_bytes(b"one %%EOF\n")
    a = spool.take_finished(f, dirs[1])
    f.write_bytes(b"two %%EOF\n")
    b = spool.take_finished(f, dirs[1])
    assert (a.read_bytes(), b.read_bytes()) == (b"one %%EOF\n", b"two %%EOF\n")
    assert a.parent != b.parent and not f.exists()
    assert spool.JOB_ID.fullmatch(a.parent.name)


def test_locked_file_retried(dirs, monkeypatch):
    f = dirs[0] / "ax4" / "print.pdf"
    f.write_bytes(b"%%EOF")

    def locked(*_):
        raise PermissionError

    monkeypatch.setattr(spool.os, "replace", locked)
    assert spool.take_finished(f, dirs[1]) is None
    assert f.exists() and list(dirs[1].iterdir()) == []


def test_growing_file_waits(dirs):
    f = dirs[0] / "ax4" / "print.pdf"
    w = spool.Watcher(lambda: [AX4], *dirs)
    f.write_bytes(b"a %%EOF")
    assert w.poll() == []
    f.write_bytes(b"a longer one %%EOF")
    assert w.poll() == [] and f.exists()


def test_jobs_keep_their_plotter(dirs):
    pdf(dirs[0] / "ax4" / "print.pdf")
    pdf(dirs[0] / "big" / "print.pdf")
    jobs = settle(spool.Watcher(lambda: [AX4, BIG], *dirs))
    info = [job_json(dirs[1], j) for j in jobs]
    assert [i["plotter"]["id"] for i in info] == ["ax4", "big"]
    page = info[0]["pages"][0]
    assert page["file"] == "page-1.kgz" and (dirs[1] / jobs[0] / "page-1.kgz").exists()
    assert page["widthMm"] == pytest.approx(210, abs=0.1)
    assert info[0]["name"] == "My page" and info[0]["warnings"] == []


def test_plotter_added_while_running(dirs):
    known = [AX4]
    w = spool.Watcher(lambda: known, *dirs)
    pdf(dirs[0] / "big" / "print.pdf")
    assert settle(w) == []
    known.append(BIG)
    assert len(settle(w)) == 1


def test_bad_pdf_is_reported(dirs):
    f = dirs[0] / "ax4" / "print.pdf"
    w = spool.Watcher(lambda: [AX4], *dirs)
    f.write_bytes(b"garbage %%EOF")
    (job,) = settle(w)
    info = job_json(dirs[1], job)
    assert info["pages"] == [] and len(info["warnings"]) == 1
    pdf(f)
    assert len(settle(w)) == 1


def test_only_old_jobs_are_cleaned(dirs):
    jobs = dirs[1]
    old, new, other = "20200101-000000-aaaaaa", "20200101-000000-bbbbbb", "holiday photos"
    for name in (old, new, other):
        (jobs / name).mkdir()
        (jobs / name / "x").write_text("x")
    week_ago = time.time() - 8 * 86400
    for name in (old, other):
        os.utime(jobs / name, (week_ago, week_ago))
    spool.clean_jobs(jobs)
    assert {p.name for p in jobs.iterdir()} == {new, other}


def test_progress_can_be_followed_until_the_job_is_whole(dirs, monkeypatch):
    source = dirs[1] / "x" / "source.pdf"
    source.parent.mkdir()
    c = canvas.Canvas(str(source))
    for text in ("one", "two"):
        c.drawString(100, 700, text)
        c.showPage()
    c.save()
    seen = []
    write = spool.write_kgz
    monkeypatch.setattr(spool, "write_kgz", lambda *a: (seen.append(dict(spool.converting)), write(*a)))
    convert = spool.convert_pdf

    def watched(path, on_page):
        return convert(path, lambda *at: (on_page(*at), seen.append(dict(spool.converting))))

    monkeypatch.setattr(spool, "convert_pdf", watched)
    spool.make_job(source, AX4)
    assert seen[:2] == [{"x": (1, 2)}, {"x": (2, 2)}]
    assert spool.converting == {} and (dirs[1] / "x" / "job.json").exists()


def test_a_name_from_the_print_system_is_used(dirs):
    source = dirs[1] / "x" / "source.pdf"
    source.parent.mkdir()
    pdf(source)
    assert job_json(dirs[1], spool.make_job(source, AX4, "letter.odt"))["name"] == "letter.odt"
