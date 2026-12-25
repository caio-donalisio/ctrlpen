"""Add and remove the printers of pen plotters on Linux. The helper must be running to add one."""

import argparse
import contextlib
import getpass
import grp
import json
import os
import re
import subprocess
import sys
from dataclasses import asdict
from pathlib import Path

from .home import default_home
from .plotters import Plotter, load_plotters
from .server import PORT

NAME = re.compile(r"[^\W_][\w .-]{0,59}")
PRESET = re.compile(r"[A-Za-z0-9-]{1,80}")


class CupsError(Exception):
    pass


def uri_of(id: str) -> str:
    return f"ipp://127.0.0.1:{PORT}/ipp/print/{id}"


def queue_of(name: str) -> str:
    return re.sub(r"\s+", "_", name)  # CUPS allows no spaces


def lpadmin(*args: str) -> None:
    """CUPS lets members of lpadmin manage printers; others need administrator rights."""
    groups = {g.gr_name for g in grp.getgrall() if getpass.getuser() in g.gr_mem}
    sudo = [] if os.geteuid() == 0 or "lpadmin" in groups else ["sudo"]
    if subprocess.run([*sudo, "lpadmin", *args]).returncode:
        raise CupsError("CUPS did not change the printer.")


def queue_uri(queue: str) -> str | None:
    env = {**os.environ, "LC_ALL": "C"}
    out = subprocess.run(["lpstat", "-v", queue], capture_output=True, text=True, env=env).stdout
    return out.split(": ", 1)[1].strip() if ": " in out else None


def save(path: Path, plotters: list[Plotter]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")  # replaced in one step: the helper never reads half a list
    tmp.write_text(json.dumps([asdict(p) for p in plotters], ensure_ascii=False, indent=2), "utf-8")
    tmp.replace(path)


def add(path: Path, name: str, preset: str, paper: str) -> None:
    if not NAME.fullmatch(name) or not PRESET.fullmatch(preset):
        raise CupsError("Use letters, numbers, spaces, dots and hyphens for the name, up to 60 characters.")
    id = re.sub(r"[^a-z0-9]+", "-", name.lower())[:40].strip("-") or "plotter"
    old = load_plotters(path)
    if any(p.id == id and p.name != name for p in old):
        raise CupsError(f"The name is too similar to that of another plotter ({id}).")
    before = queue_uri(queue_of(name))
    if before not in (None, uri_of(id)):
        raise CupsError(f"There is already another printer named {queue_of(name)}.")
    # First the list: CUPS asks the helper about the printer while adding it.
    save(path, [*(p for p in old if p.id != id), Plotter(id, name, preset)])
    try:
        lpadmin(
            "-p", queue_of(name), "-D", name, "-v", uri_of(id), "-m", "everywhere", "-E",
            "-u", f"allow:{getpass.getuser()}",
            "-o", f"PageSize={paper}", "-o", "printer-is-shared=false",
            # Prints made while the helper isn't running wait for it.
            "-o", "printer-error-policy=retry-job",
        )  # fmt: skip
    except CupsError:
        save(path, old)
        if before is None:
            with contextlib.suppress(CupsError):  # CUPS keeps a printer it could not finish
                lpadmin("-x", queue_of(name))
        raise
    print(f"{queue_of(name)} is ready in the print dialog.")


def remove(path: Path, plotter: Plotter) -> None:
    if queue_uri(queue_of(plotter.name)) == uri_of(plotter.id):
        lpadmin("-x", queue_of(plotter.name))
    save(path, [p for p in load_plotters(path) if p.id != plotter.id])
    print(f"Removed {plotter.name}.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="pen_printer.cups", description=__doc__)
    parser.add_argument("--home", type=Path, default=default_home())
    commands = parser.add_subparsers(dest="command", required=True)
    adding = commands.add_parser("add")
    adding.add_argument("--name", required=True, help="as the print dialog will show it")
    adding.add_argument("--preset", required=True, help="ax4, 4xidraw, eleksdraw, grbl-plotter, axidraw-v3, ...")
    adding.add_argument("--paper", default="A4", choices=["A4", "Letter", "A3", "A5", "Legal"])
    commands.add_parser("remove").add_argument("--name", required=True)
    commands.add_parser("remove-all")
    commands.add_parser("list")
    args = parser.parse_args(argv)
    path = args.home / "plotters.json"
    try:
        if args.command == "add":
            add(path, args.name.strip(), args.preset, args.paper)
            return 0
        plotters = load_plotters(path)
        if args.command == "list":
            print("\n".join(p.name for p in plotters))
            return 0
        chosen = [p for p in plotters if args.command == "remove-all" or p.name == args.name]
        if args.command == "remove" and not chosen:
            raise CupsError(f"There is no plotter named {args.name}.")
        for plotter in chosen:
            remove(path, plotter)
        return 0
    except (CupsError, OSError) as e:
        print(e, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
