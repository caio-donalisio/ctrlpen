"""Serve the app and its print jobs to this computer's browser, and to nothing else."""

import json
import os
import re
import socket
import struct
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from . import ipp
from .spool import JOB_ID, converting

PORT = 8737
JOB_FILE = re.compile(rf"/print-jobs/({JOB_ID.pattern})/(job\.json|page-[0-9]{{1,4}}\.kgz)")
PRINTER = re.compile(r"/ipp/print/([a-z0-9-]{1,40})")
# Spelled out because Windows takes these from the registry, where they are often wrong.
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".wasm": "application/wasm",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
}


# Linux lists every connection with the user it belongs to.
CONNECTIONS = Path("/proc/net/tcp")


def _allowed_users() -> set[int]:
    """Ourselves, and CUPS: root, and the user it runs its programs as."""
    if os.name == "nt":
        return set()
    import pwd

    return {os.getuid(), 0, *(u.pw_uid for u in pwd.getpwall() if u.pw_name in ("lp", "cups"))}


ALLOWED_USERS = _allowed_users()


def _user_of(client: tuple[str, int], server: tuple[str, int]) -> int | None:
    """Who holds the other end of this connection. None if nobody does any more: Linux lists a connection
    whose program hung up as root's."""

    def entry(address: tuple[str, int]) -> str:
        return f"{struct.unpack('=I', socket.inet_aton(address[0]))[0]:08X}:{address[1]:04X}"

    for line in CONNECTIONS.read_text().splitlines()[1:]:
        _, local, remote, state, _, _, _, uid, _, inode, *_ = line.split()
        if (local, remote, state) == (entry(client), entry(server), "01") and inode != "0":
            return int(uid)
    return None


def _length(text: str, base: int) -> int:
    """Digits only: int() also takes a minus sign, which would read without end."""
    if not re.fullmatch(r"[0-9]{1,12}" if base == 10 else r"[0-9A-Fa-f]{1,8}", text):
        raise ipp.BrokenOff
    return int(text, base)


class _Server(ThreadingHTTPServer):
    # On Windows, address reuse would let a second copy listen on the same port.
    allow_reuse_address = os.name != "nt"
    app: Path
    jobs: Path
    printers: ipp.Printers | None


def make_server(app_dir: Path, jobs_dir: Path, port: int = PORT, printers: ipp.Printers | None = None) -> ThreadingHTTPServer:
    server = _Server(("127.0.0.1", port), _Handler)
    server.app, server.jobs = app_dir.resolve(), jobs_dir.resolve()
    server.printers = printers
    return server


class _Handler(BaseHTTPRequestHandler):
    server: _Server
    protocol_version = "HTTP/1.1"  # CUPS sends prints in chunks
    timeout = 60

    def _allowed(self, *other_names: str) -> bool:
        """Only this computer's own pages and, where we can tell, only this user's programs."""
        # A web page can point its own domain at 127.0.0.1; checking the host keeps it from
        # reading what was printed.
        port = self.server.server_address[1]
        host = f"127.0.0.1:{port}"
        if self.headers.get("Host") not in (host, *(f"{name}:{port}" for name in other_names)) or self.headers.get("Origin") not in (None, f"http://{host}"):
            self.close_connection = True
            self.send_error(403)
            return False
        if CONNECTIONS.exists() and _user_of(self.client_address, self.connection.getsockname()) not in ALLOWED_USERS:
            self.close_connection = True
            self.send_error(403)
            return False
        return True

    def do_POST(self) -> None:
        """A print from CUPS."""
        self.close_connection = True  # whatever is left unread must not be taken for the next request
        if not self._allowed("localhost"):  # as CUPS calls it
            return
        match = PRINTER.fullmatch(self.path)
        printers = self.server.printers
        plotter = printers.find(match[1]) if printers and match else None
        if not plotter:
            self.send_error(404)
            return
        # A web page can't send this type to another address without asking first, and we never say yes.
        if self.headers.get("Content-Type") != "application/ipp":
            self.send_error(415)
            return
        try:
            body = printers.answer(plotter, f"ipp://127.0.0.1:{self.server.server_address[1]}{self.path}", self._body())
        except (ipp.BrokenOff, ValueError):
            self.send_error(400)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/ipp")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def _body(self) -> ipp.Read:
        """Read the request like a file, whether it came in chunks or with its length."""
        chunked = self.headers.get("Transfer-Encoding", "").lower() == "chunked"
        left = 0 if chunked else _length(self.headers.get("Content-Length", "0"), 10)
        ended = not chunked

        def next_chunk() -> None:
            nonlocal left, ended
            left = _length(self.rfile.readline(100).split(b";")[0].decode("latin-1").strip(), 16)
            if left == 0:
                ended = True
                while self.rfile.readline(1000).strip():
                    pass

        def read(n: int) -> bytes:
            nonlocal left
            out = b""
            while len(out) < n:
                if left == 0:
                    if ended:
                        break
                    next_chunk()
                    continue
                data = self.rfile.read(min(left, n - len(out)))
                if not data:
                    raise ipp.BrokenOff
                out += data
                left -= len(data)
                if left == 0 and not ended:
                    self.rfile.readline(10)
            return out

        return read

    def do_GET(self) -> None:
        if not self._allowed():
            return
        path = unquote(urlsplit(self.path).path)
        match = JOB_FILE.fullmatch(path)
        if match and match[2] == "job.json" and (at := converting.get(match[1])):
            self._send(202, "application/json", json.dumps({"page": at[0], "pages": at[1]}).encode(), "no-store")
            return
        file = self._find(path)
        try:
            body = file.read_bytes() if file else None
        except OSError:
            body = None
        if body is None:
            self.send_error(404)
            return
        cache = "no-store" if file.is_relative_to(self.server.jobs) else "no-cache"
        self._send(200, TYPES.get(file.suffix, "application/octet-stream"), body, cache)

    def _send(self, status: int, kind: str, body: bytes, cache: str) -> None:
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)

    def _find(self, path: str) -> Path | None:
        if path.startswith("/print-jobs/"):
            match = JOB_FILE.fullmatch(path)
            return self.server.jobs / match[1] / match[2] if match else None
        parts = path.lstrip("/").split("/") if path != "/" else ["index.html"]
        if any(p in ("", ".", "..") or "\\" in p or ":" in p for p in parts):
            return None
        file = self.server.app.joinpath(*parts).resolve()
        return file if file.is_relative_to(self.server.app) and file.is_file() else None

    def log_message(self, *args) -> None:
        pass  # runs without a console
