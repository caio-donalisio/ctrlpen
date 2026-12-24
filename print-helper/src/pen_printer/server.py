"""Serve the app and its print jobs to this computer's browser, and to nothing else."""

import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from .spool import JOB_ID

PORT = 8737
JOB_FILE = re.compile(rf"/print-jobs/({JOB_ID.pattern})/(job\.json|page-[0-9]{{1,4}}\.kgz)")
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


class _Server(ThreadingHTTPServer):
    # On Windows, address reuse would let a second copy listen on the same port.
    allow_reuse_address = os.name != "nt"
    app: Path
    jobs: Path


def make_server(app_dir: Path, jobs_dir: Path, port: int = PORT) -> ThreadingHTTPServer:
    server = _Server(("127.0.0.1", port), _Handler)
    server.app, server.jobs = app_dir.resolve(), jobs_dir.resolve()
    return server


class _Handler(BaseHTTPRequestHandler):
    server: _Server

    def do_GET(self) -> None:
        # A web page can point its own domain at 127.0.0.1; checking the host keeps it from
        # reading what was printed.
        host = f"127.0.0.1:{self.server.server_address[1]}"
        if self.headers.get("Host") != host or self.headers.get("Origin") not in (None, f"http://{host}"):
            self.send_error(403)
            return
        file = self._find(unquote(urlsplit(self.path).path))
        try:
            body = file.read_bytes() if file else None
        except OSError:
            body = None
        if body is None:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(file.suffix, "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-store" if file.is_relative_to(self.server.jobs) else "no-cache")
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
