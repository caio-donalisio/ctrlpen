"""Wait for prints and open each one in the CtrlPen app."""

import argparse
import logging
import os
import queue
import shutil
import subprocess
import sys
import threading
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path

from .home import default_home
from .ipp import Printers
from .plotters import PlotterList
from .server import PORT, make_server
from .spool import Watcher, clean_jobs, converting, make_job

log = logging.getLogger("pen_printer")
POLL_SECONDS = 0.5
WINDOWS = os.name == "nt"
BROWSERS = (
    ("ProgramFiles(x86)", r"Microsoft\Edge\Application\msedge.exe"),
    ("ProgramFiles", r"Microsoft\Edge\Application\msedge.exe"),
    ("ProgramFiles", r"Google\Chrome\Application\chrome.exe"),
    ("LOCALAPPDATA", r"Google\Chrome\Application\chrome.exe"),
)

LINUX_BROWSERS = ("google-chrome", "google-chrome-stable", "microsoft-edge", "microsoft-edge-stable", "chromium", "chromium-browser")


def find_browser() -> Path | None:
    """Edge or Chrome, by name: other browsers can't talk to the plotter over USB."""
    if WINDOWS:
        paths = (Path(os.environ.get(variable, "")) / path for variable, path in BROWSERS)
        return next((p for p in paths if p.is_file()), None)
    return next((Path(p) for name in LINUX_BROWSERS if (p := shutil.which(name))), None)


def open_app(job: str | None = None) -> None:
    url = f"http://127.0.0.1:{PORT}/" + (f"?print={job}" if job else "")
    if browser := find_browser():
        subprocess.Popen([browser, url])
        return
    log.error("Edge or Chrome is needed. Open this address in one of them: %s", url)


def convert_waiting(waiting: queue.SimpleQueue) -> None:
    """Turn prints into jobs, one after another, while the main loop keeps taking new ones."""
    while True:
        source, *details = waiting.get()
        try:
            make_job(source, *details)
        except Exception:
            log.exception("Could not make a job of %s", source)


def main() -> int:
    shared = Path(os.environ.get("ProgramData", Path.home())) / "PenPrinter"
    parser = argparse.ArgumentParser(prog="pen_printer", description=__doc__)
    parser.add_argument("--home", type=Path, default=default_home(), help="holds app, jobs and plotters.json")
    parser.add_argument("--spool", type=Path, default=shared / "spool")
    parser.add_argument("--open", action="store_true", help="open the app, and start waiting if nothing is yet")
    args = parser.parse_args()

    jobs = args.home / "jobs"
    jobs.mkdir(parents=True, exist_ok=True)
    handlers: list[logging.Handler] = [RotatingFileHandler(args.home / "helper.log", maxBytes=500_000, backupCount=1)]
    if sys.stderr:  # None when started without a console
        handlers.append(logging.StreamHandler())
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", handlers=handlers)
    logging.getLogger("pdfminer").setLevel(logging.ERROR)

    plotters = PlotterList(args.home / "plotters.json")
    received: queue.SimpleQueue = queue.SimpleQueue()
    # Windows writes prints to files; elsewhere CUPS sends them here.
    printers = None if WINDOWS else Printers(plotters, jobs, lambda *print_: received.put(print_))
    try:
        server = make_server(args.home / "app", jobs, PORT, printers)
    except OSError as e:
        if args.open:
            open_app()
            return 0
        log.error("Port %d is in use. Is CtrlPen already running? (%s)", PORT, e)
        return 1
    threading.Thread(target=server.serve_forever, daemon=True).start()
    if args.open:
        open_app()
    clean_jobs(jobs)
    watcher = Watcher(plotters, args.spool, jobs)
    waiting: queue.SimpleQueue = queue.SimpleQueue()
    threading.Thread(target=convert_waiting, args=(waiting,), daemon=True).start()
    log.info("Waiting for prints")
    while True:
        try:
            taken = watcher.poll()
            while not received.empty():
                taken.append(received.get())
            for source, *details in taken:
                job = source.parent.name
                log.info("New print: %s", job)
                converting[job] = (0, 0)
                waiting.put((source, *details))
                open_app(job)  # at once: it shows how far the conversion is
        except Exception:
            log.exception("Something went wrong; still waiting for prints")
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
