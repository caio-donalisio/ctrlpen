"""Wait for prints and open each one in the CtrlPen app."""

import argparse
import logging
import os
import subprocess
import sys
import threading
import time
from logging.handlers import RotatingFileHandler
from pathlib import Path

from .plotters import PlotterList
from .server import PORT, make_server
from .spool import Watcher, clean_jobs

log = logging.getLogger("pen_printer")
POLL_SECONDS = 0.5
BROWSERS = (
    ("ProgramFiles(x86)", r"Microsoft\Edge\Application\msedge.exe"),
    ("ProgramFiles", r"Microsoft\Edge\Application\msedge.exe"),
    ("ProgramFiles", r"Google\Chrome\Application\chrome.exe"),
    ("LOCALAPPDATA", r"Google\Chrome\Application\chrome.exe"),
)


def open_app(job: str | None = None) -> None:
    """Open Edge or Chrome by name: other browsers can't talk to the plotter over USB."""
    url = f"http://127.0.0.1:{PORT}/" + (f"?print={job}" if job else "")
    for variable, path in BROWSERS:
        browser = Path(os.environ.get(variable, "")) / path
        if browser.is_file():
            subprocess.Popen([browser, url])
            return
    log.error("Edge or Chrome is needed. Open this address in one of them: %s", url)


def main() -> int:
    local = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PenPrinter"
    shared = Path(os.environ.get("ProgramData", Path.home())) / "PenPrinter"
    parser = argparse.ArgumentParser(prog="pen_printer", description=__doc__)
    parser.add_argument("--home", type=Path, default=local, help="holds app, jobs and plotters.json")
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

    try:
        server = make_server(args.home / "app", jobs)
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
    watcher = Watcher(PlotterList(args.home / "plotters.json"), args.spool, jobs)
    log.info("Waiting for prints")
    while True:
        try:
            for job in watcher.poll():
                log.info("New print: %s", job)
                open_app(job)
        except Exception:
            log.exception("Something went wrong; still waiting for prints")
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
