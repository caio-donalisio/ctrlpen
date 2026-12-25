"""The list of plotters, written by the Windows scripts or, on Linux, by cups.py."""

import json
import logging
import re
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger(__name__)
ID = re.compile(r"[a-z0-9-]{1,40}")


@dataclass(frozen=True)
class Plotter:
    id: str
    name: str
    preset: str


def load_plotters(path: Path) -> list[Plotter]:
    try:
        entries = json.loads(path.read_text("utf-8-sig"))
    except FileNotFoundError:
        return []
    except (OSError, ValueError) as e:
        log.warning("Could not read %s: %s", path, e)
        return []
    out: list[Plotter] = []
    for entry in entries if isinstance(entries, list) else []:
        values = [entry.get(k) for k in ("id", "name", "preset")] if isinstance(entry, dict) else [None]
        # The id becomes a folder name, so it must not be able to point anywhere else.
        if not all(isinstance(v, str) and v for v in values) or not ID.fullmatch(values[0]):
            log.warning("Skipped an invalid plotter: %r", entry)
        elif any(p.id == values[0] for p in out):
            log.warning("Skipped a repeated plotter id: %s", values[0])
        else:
            out.append(Plotter(*values))
    return out


class PlotterList:
    """Calling it gives the current plotters, reading the file again only after it changes."""

    def __init__(self, path: Path):
        self._path = path
        self._version: tuple[int, int] | None = None
        self._plotters: list[Plotter] = []

    def __call__(self) -> list[Plotter]:
        try:
            stat = self._path.stat()
        except OSError:
            self._version = None
            return []
        if self._version != (stat.st_mtime_ns, stat.st_size):
            self._version = stat.st_mtime_ns, stat.st_size
            self._plotters = load_plotters(self._path)
        return self._plotters
