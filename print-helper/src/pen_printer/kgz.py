"""The Kurvengefahr document format (.kgz): a zip with document.json and the images it uses."""

import json
import uuid
import zipfile
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from .convert import Page

SCHEMA_VERSION = 10


def element(kind: str, params: dict, *, x: float = 0, y: float = 0, rotation: float = 0, **extra) -> dict:
    transform = {"x": x, "y": y, "rotation": rotation, "scaleX": 1, "scaleY": 1}
    return {"id": str(uuid.uuid4()), "type": kind, "transform": transform, "params": params, "pen": 0, **extra}


def write_kgz(page: "Page", name: str, out: Path) -> None:
    document = {
        "kind": "kurvengefahr/document",
        "schemaVersion": SCHEMA_VERSION,
        "document": {"name": name, "elements": page.elements, "selectedIds": [], "fiducial": None},
    }
    with zipfile.ZipFile(out, "w") as z:
        z.writestr("document.json", json.dumps(document, ensure_ascii=False), zipfile.ZIP_DEFLATED)
        for image_id, png in page.images.items():
            z.writestr(f"images/{image_id}.png", png, zipfile.ZIP_STORED)
