"""Pick up finished print files and turn each into a job folder the app can open."""

import json
import logging
import os
import re
import secrets
import shutil
import time
from collections.abc import Callable
from dataclasses import asdict
from datetime import datetime
from pathlib import Path

import pypdfium2 as pdfium

from .convert import convert_pdf
from .kgz import write_kgz
from .plotters import Plotter

log = logging.getLogger(__name__)
JOB_ID = re.compile(r"[0-9]{8}-[0-9]{6}-[0-9a-f]{6}")
KEEP_DAYS = 7

converting: dict[str, tuple[int, int]] = {}
"""Prints on their way to becoming jobs: the page being converted and how many there are, 0 if not known yet."""


def new_job_folder(jobs: Path) -> Path:
    folder = jobs / f"{datetime.now():%Y%m%d-%H%M%S}-{secrets.token_hex(3)}"
    folder.mkdir(parents=True)
    return folder


def take_finished(spool: Path, jobs: Path) -> Path | None:
    """Move a complete print file into a new job folder, freeing the way for the next print."""
    try:
        with spool.open("rb") as f:
            f.seek(max(0, spool.stat().st_size - 64))
            if b"%%EOF" not in f.read():
                return None
    except (FileNotFoundError, PermissionError):
        return None
    folder = new_job_folder(jobs)
    try:
        os.replace(spool, folder / "source.pdf")
    except OSError as e:
        folder.rmdir()
        if not isinstance(e, PermissionError):  # still being written: just try again
            log.warning("Could not take %s: %s", spool, e)
        return None
    return folder / "source.pdf"


def make_job(source: Path, plotter: Plotter, print_name: str | None = None) -> str:
    """Convert a taken print. A file that can't be read still gives a job, to tell the user."""
    folder = source.parent
    converting.setdefault(folder.name, (0, 0))
    pages, warnings, name = [], [], plotter.name
    try:
        name = (print_name or "").strip()[:80] or _title(source) or name
        for i, page in enumerate(converted := convert_pdf(source, lambda *at: converting.update({folder.name: at})), 1):
            title = name if len(converted) == 1 else f"{name} ({i})"
            write_kgz(page, title, folder / f"page-{i}.kgz")
            pages.append({"file": f"page-{i}.kgz", "widthMm": page.width_mm, "heightMm": page.height_mm})
            warnings += page.warnings
    except Exception:
        log.exception("Could not convert %s", source)
        pages, warnings = [], ["This print could not be read. Try printing it again."]
    info = {"name": name, "plotter": asdict(plotter), "pages": pages, "warnings": warnings}
    try:
        # Written last: a job exists for the app only once it is whole.
        (folder / "job.json").write_text(json.dumps(info, ensure_ascii=False), "utf-8")
    finally:
        converting.pop(folder.name, None)
    source.unlink(missing_ok=True)
    return folder.name


def _title(source: Path) -> str:
    with pdfium.PdfDocument(source) as doc:
        title = doc.get_metadata_dict().get("Title", "")
    return title.removeprefix("Microsoft Word - ").strip()[:80]


def clean_jobs(jobs: Path) -> None:
    limit = time.time() - KEEP_DAYS * 86400
    for folder in jobs.iterdir():
        if JOB_ID.fullmatch(folder.name) and folder.is_dir() and not folder.is_symlink():
            if folder.stat().st_mtime < limit:
                shutil.rmtree(folder, ignore_errors=True)


class Watcher:
    def __init__(self, plotters: Callable[[], list[Plotter]], spool: Path, jobs: Path):
        self._plotters, self._spool, self._jobs = plotters, spool, jobs
        self._sizes: dict[str, int] = {}

    def poll(self) -> list[tuple[Path, Plotter]]:
        """The prints whose size has not changed since the last poll, taken and ready for make_job."""
        taken = []
        for plotter in self._plotters():
            file = self._spool / plotter.id / "print.pdf"
            try:
                size = file.stat().st_size
            except OSError:
                self._sizes.pop(plotter.id, None)
                continue
            if self._sizes.get(plotter.id) != size:
                self._sizes[plotter.id] = size
                continue
            if source := take_finished(file, self._jobs):
                self._sizes.pop(plotter.id, None)
                taken.append((source, plotter))
        return taken
