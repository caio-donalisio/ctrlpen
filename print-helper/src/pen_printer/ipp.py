"""Be a network printer for this computer only, so CUPS can print to a plotter without a driver.

Just enough of IPP (RFC 8010 and 8011) for a CUPS "everywhere" queue. A print is finished for CUPS as
soon as it is received whole; what happens next is the app's business.
"""

import itertools
import logging
import re
import shutil
import struct
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from .plotters import Plotter
from .spool import new_job_folder

log = logging.getLogger(__name__)

PRINT_JOB, VALIDATE_JOB, CANCEL_JOB, GET_JOB_ATTRIBUTES, GET_JOBS, GET_PRINTER_ATTRIBUTES = 2, 4, 8, 9, 10, 11
OK, BAD_REQUEST, NOT_POSSIBLE, TOO_LARGE, NOT_PDF, UNSUPPORTED = 0, 0x0400, 0x0404, 0x0408, 0x040A, 0x0501
MAX_ATTRIBUTES, MAX_DOCUMENT = 1 << 20, 1 << 28

# Value tags
INTEGER, BOOLEAN, ENUM, RESOLUTION, RANGE = 0x21, 0x22, 0x23, 0x32, 0x33
TEXT, NAME, KEYWORD, URI, CHARSET, LANGUAGE, MIME = 0x41, 0x42, 0x44, 0x45, 0x47, 0x48, 0x49
BEGIN, END, MEMBER = 0x34, 0x37, 0x4A

# In hundredths of a millimeter
PAPER = {
    "iso_a4_210x297mm": (21000, 29700),
    "na_letter_8.5x11in": (21590, 27940),
    "iso_a3_297x420mm": (29700, 42000),
    "iso_a5_148x210mm": (14800, 21000),
    "na_legal_8.5x14in": (21590, 35560),
}
# 0.01 mm. With none at all, CUPS calls every size "Borderless" while the default stays plain "A4", a size that
# then doesn't exist, and its filters crash on that.
MARGIN = 1
JOB_NUMBER = re.compile(r"^\d+ - ")  # CUPS puts it in front of the name
Read = Callable[[int], bytes]


class BrokenOff(Exception):
    """The request ended early or makes no sense."""


@dataclass
class Printers:
    """What the server needs to accept prints."""

    plotters: Callable[[], list[Plotter]]
    jobs: Path
    receive: Callable[[Path, Plotter, str], None]

    def __post_init__(self) -> None:
        self._ids = itertools.count(1)

    def find(self, id: str) -> Plotter | None:
        return next((p for p in self.plotters() if p.id == id), None)

    def answer(self, plotter: Plotter, uri: str, read: Read) -> bytes:
        operation, request, attributes = _read_header(read)
        reply, status = b"", OK
        if operation == PRINT_JOB:
            status = self._take(plotter, JOB_NUMBER.sub("", attributes.get("job-name", "")), read)
            if status == OK:
                reply = _job(uri, next(self._ids))
        elif operation == GET_PRINTER_ATTRIBUTES:
            reply = b"\x04" + _describe(plotter, uri)
        elif operation == GET_JOB_ATTRIBUTES:
            reply = _job(uri, 1)
        elif operation == CANCEL_JOB:
            status = NOT_POSSIBLE  # it is already finished
        elif operation not in (VALIDATE_JOB, GET_JOBS):
            status = UNSUPPORTED
        head = _attr("attributes-charset", CHARSET, "utf-8") + _attr("attributes-natural-language", LANGUAGE, "en")
        return struct.pack(">HHI", 0x0200, status, request) + b"\x01" + head + reply + b"\x03"

    def _take(self, plotter: Plotter, name: str, read: Read) -> int:
        folder = new_job_folder(self.jobs)
        source, status, size = folder / "source.pdf", OK, 0
        try:
            with source.open("wb") as f:
                while chunk := read(1 << 16):
                    if size == 0 and not chunk.startswith(b"%PDF"):
                        status = NOT_PDF
                    size += len(chunk)
                    if size > MAX_DOCUMENT:
                        status = TOO_LARGE
                    if status == OK:
                        f.write(chunk)
            if size == 0:
                status = BAD_REQUEST
        except BaseException:
            shutil.rmtree(folder, ignore_errors=True)
            raise
        if status == OK:
            self.receive(source, plotter, name)
        else:
            log.warning("Refused a print for %s (0x%04x)", plotter.name, status)
            shutil.rmtree(folder, ignore_errors=True)
        return status


def _read_header(read: Read) -> tuple[int, int, dict[str, str]]:
    left = MAX_ATTRIBUTES

    def take(n: int) -> bytes:
        nonlocal left
        left -= n
        data = read(n) if n and left >= 0 else b""
        if len(data) != n:
            raise BrokenOff
        return data

    major, _, operation, request = struct.unpack(">BBHI", take(8))
    if major not in (1, 2):
        raise BrokenOff
    attributes: dict[str, str] = {}
    while (tag := take(1)[0]) != 0x03:
        if tag < 0x10:  # the start of a group
            continue
        name = take(struct.unpack(">H", take(2))[0]).decode("utf-8", "replace")
        value = take(struct.unpack(">H", take(2))[0])
        if name and tag in (NAME, TEXT):
            attributes[name] = value.decode("utf-8", "replace")
    return operation, request, attributes


def _value(tag: int, value) -> bytes:
    if tag in (INTEGER, ENUM):
        return struct.pack(">i", value)
    if tag == BOOLEAN:
        return bytes([value])
    if tag == RESOLUTION:
        return struct.pack(">iib", value, value, 3)  # dots per inch
    if tag == RANGE:
        return struct.pack(">ii", *value)
    return value.encode()


def _attr(name: str, tag: int, *values) -> bytes:
    out = b""
    for i, value in enumerate(values):
        key = name.encode() if i == 0 else b""
        out += struct.pack(">BH", tag, len(key)) + key
        if tag == BEGIN:
            out += b"\0\0" + value + struct.pack(">BHH", END, 0, 0)
        else:
            data = _value(tag, value)
            out += struct.pack(">H", len(data)) + data
    return out


def _collection(**members: tuple) -> bytes:
    out = b""
    for name, (tag, value) in members.items():
        out += _attr("", MEMBER, name.replace("_", "-")) + _attr("", tag, value)
    return out


def _media(paper: str) -> bytes:
    x, y = PAPER[paper]
    size = _collection(x_dimension=(INTEGER, x), y_dimension=(INTEGER, y))
    edges = {f"media_{edge}_margin": (INTEGER, MARGIN) for edge in ("bottom", "left", "right", "top")}
    return _collection(media_size=(BEGIN, size), **edges)


def _job(uri: str, id: int) -> bytes:
    return (
        b"\x02"
        + _attr("job-id", INTEGER, id)
        + _attr("job-uri", URI, f"{uri}/{id}")
        + _attr("job-state", ENUM, 9)  # completed
        + _attr("job-state-reasons", KEYWORD, "job-completed-successfully")
    )


def _describe(plotter: Plotter, uri: str) -> bytes:
    a4 = "iso_a4_210x297mm"
    sizes = [_collection(x_dimension=(INTEGER, x), y_dimension=(INTEGER, y)) for x, y in PAPER.values()]
    parts = [
        ("printer-uri-supported", URI, uri),
        ("uri-security-supported", KEYWORD, "none"),
        ("uri-authentication-supported", KEYWORD, "none"),
        ("printer-name", NAME, plotter.id),
        ("printer-info", TEXT, plotter.name),
        ("printer-make-and-model", TEXT, "CtrlPen Pen Plotter"),
        ("printer-state", ENUM, 3),  # idle
        ("printer-state-reasons", KEYWORD, "none"),
        ("printer-is-accepting-jobs", BOOLEAN, True),
        ("printer-up-time", INTEGER, 1),
        ("queued-job-count", INTEGER, 0),
        ("ipp-versions-supported", KEYWORD, "1.1", "2.0"),
        ("operations-supported", ENUM, PRINT_JOB, VALIDATE_JOB, CANCEL_JOB, GET_JOB_ATTRIBUTES, GET_JOBS, GET_PRINTER_ATTRIBUTES),
        ("charset-configured", CHARSET, "utf-8"),
        ("charset-supported", CHARSET, "utf-8"),
        ("natural-language-configured", LANGUAGE, "en"),
        ("generated-natural-language-supported", LANGUAGE, "en"),
        ("document-format-default", MIME, "application/pdf"),
        ("document-format-supported", MIME, "application/pdf"),
        ("compression-supported", KEYWORD, "none"),
        ("pdl-override-supported", KEYWORD, "attempted"),
        ("color-supported", BOOLEAN, True),
        ("print-color-mode-default", KEYWORD, "color"),
        ("print-color-mode-supported", KEYWORD, "color", "monochrome"),
        ("printer-resolution-default", RESOLUTION, 600),
        ("printer-resolution-supported", RESOLUTION, 600),
        ("copies-default", INTEGER, 1),
        ("copies-supported", RANGE, (1, 1)),
        ("sides-default", KEYWORD, "one-sided"),
        ("sides-supported", KEYWORD, "one-sided"),
        ("media-default", KEYWORD, a4),
        ("media-ready", KEYWORD, a4),
        ("media-supported", KEYWORD, *PAPER),
        ("media-size-supported", BEGIN, *sizes),
        ("media-col-default", BEGIN, _media(a4)),
        ("media-col-ready", BEGIN, _media(a4)),
        ("media-col-database", BEGIN, *(_media(p) for p in PAPER)),
        ("media-col-supported", KEYWORD, "media-size", *(f"media-{e}-margin" for e in ("bottom", "left", "right", "top"))),
        *((f"media-{e}-margin-supported", INTEGER, MARGIN) for e in ("bottom", "left", "right", "top")),
    ]
    return b"".join(_attr(*p) for p in parts)
