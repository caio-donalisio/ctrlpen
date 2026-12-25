"""Where the helper keeps the app, the plotter list and the jobs."""

import os
from pathlib import Path


def default_home() -> Path:
    if os.name == "nt":
        return Path(os.environ.get("LOCALAPPDATA", Path.home())) / "PenPrinter"
    return Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share") / "ctrlpen"
