import http.client
import socket
import struct
import threading

import pytest

from pen_printer import ipp, server
from pen_printer.plotters import Plotter
from pen_printer.server import make_server

AX4 = Plotter("ax4", "AX4 Plotter", "ax4")
PDF = b"%PDF-1.7 " + b"x" * 200_000 + b"%%EOF"


@pytest.fixture
def printer(tmp_path):
    received = []
    (tmp_path / "jobs").mkdir()
    http_server = make_server(tmp_path, tmp_path / "jobs", 0, ipp.Printers(lambda: [AX4], tmp_path / "jobs", lambda *a: received.append(a)))
    port = http_server.server_address[1]
    threading.Thread(target=http_server.serve_forever, daemon=True).start()

    def send(op, *attributes, document=b"", path="/ipp/print/ax4", chunked=False, cut=None, **headers):
        body = struct.pack(">HHI", 0x0200, op, 7) + b"\x01"
        for tag, name, value in ((0x47, "attributes-charset", b"utf-8"), *attributes):
            body += struct.pack(">BH", tag, len(name)) + name.encode() + struct.pack(">H", len(value)) + value
        body = (body + b"\x03" + document)[:cut]
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        headers = {"Content-Type": "application/ipp", **{k.replace("_", "-"): v for k, v in headers.items()}}
        data = (body[i : i + 5000] for i in range(0, len(body), 5000)) if chunked else body
        c.request("POST", path, data, headers, encode_chunked=chunked)
        r = c.getresponse()
        answer = r.read()
        return r.status, struct.unpack(">H", answer[2:4])[0] if r.status == 200 else None, answer

    send.received, send.jobs, send.port = received, tmp_path / "jobs", port
    yield send
    http_server.shutdown()
    http_server.server_close()


NAME = (0x42, "job-name", "12 - Olá.odt".encode())  # CUPS puts its job number in front


@pytest.mark.parametrize("chunked", [False, True])
def test_a_print_is_taken_whole_with_its_name(printer, chunked):
    assert printer(ipp.PRINT_JOB, NAME, document=PDF, chunked=chunked)[:2] == (200, 0)
    [(source, plotter, name)] = printer.received
    assert source.read_bytes() == PDF and (plotter, name) == (AX4, "Olá.odt")


def test_describes_a_printer_that_takes_pdf(printer):
    status, code, answer = printer(ipp.GET_PRINTER_ATTRIBUTES)
    assert (status, code) == (200, 0)
    for text in (b"application/pdf", b"AX4 Plotter", b"iso_a4_210x297mm", b"/ipp/print/ax4"):
        assert text in answer


def test_only_pdf_is_accepted(printer):
    assert printer(ipp.PRINT_JOB, document=b"\x89PNG")[1] == 0x040A
    assert printer.received == [] and list(printer.jobs.iterdir()) == []


def test_a_print_that_breaks_off_leaves_nothing(printer):
    assert printer(ipp.PRINT_JOB, cut=20)[0] == 400
    assert printer.received == [] and list(printer.jobs.iterdir()) == []


def test_a_print_that_is_too_large_is_refused(printer, monkeypatch):
    monkeypatch.setattr(ipp, "MAX_DOCUMENT", 1000)
    assert printer(ipp.PRINT_JOB, document=PDF)[1] == 0x0408
    assert printer.received == [] and list(printer.jobs.iterdir()) == []


def test_unknown_operations_and_plotters(printer):
    assert printer(0x3FFF)[1] == 0x0501
    assert printer(ipp.PRINT_JOB, document=PDF, path="/ipp/print/other")[0] == 404


def test_cups_calls_this_computer_localhost(printer):
    port = printer.port
    assert printer(ipp.PRINT_JOB, document=PDF, Host=f"localhost:{port}")[:2] == (200, 0)
    assert printer(ipp.PRINT_JOB, document=PDF, Host=f"localhost:{port}", Origin=f"http://localhost:{port}")[0] == 403


def test_web_pages_cannot_print(printer):
    assert printer(ipp.PRINT_JOB, document=PDF, Origin="http://evil.example")[0] == 403
    assert printer(ipp.PRINT_JOB, document=PDF, Host="evil.example")[0] == 403
    assert printer(ipp.PRINT_JOB, document=PDF, Content_Type="text/plain")[0] == 415
    assert printer.received == []


def test_nothing_is_accepted_where_windows_does_the_printing(tmp_path):
    http_server = make_server(tmp_path, tmp_path, 0)
    threading.Thread(target=http_server.serve_forever, daemon=True).start()
    c = http.client.HTTPConnection("127.0.0.1", http_server.server_address[1], timeout=5)
    c.request("POST", "/ipp/print/ax4", b"x", {"Content-Type": "application/ipp"})
    assert c.getresponse().status == 404
    http_server.shutdown()
    http_server.server_close()


@pytest.mark.parametrize("head", ["Content-Length: -1\r\n\r\n", "Transfer-Encoding: chunked\r\n\r\n-5\r\n", "Transfer-Encoding: chunked\r\n\r\nzz\r\n"])
def test_lengths_that_make_no_sense(printer, head):
    with socket.create_connection(("127.0.0.1", printer.port), timeout=5) as s:
        start = f"POST /ipp/print/ax4 HTTP/1.1\r\nHost: 127.0.0.1:{printer.port}\r\nContent-Type: application/ipp\r\n"
        s.sendall((start + head).encode())  # and stays open: the answer must not wait for more
        assert b" 400 " in s.recv(100)


@pytest.mark.skipif(not server.CONNECTIONS.exists(), reason="Linux only")
def test_other_users_of_the_computer_cannot_print(printer, monkeypatch):
    assert printer(ipp.PRINT_JOB, document=PDF)[0] == 200  # sent by ourselves
    monkeypatch.setattr(server, "ALLOWED_USERS", {54321})
    assert printer(ipp.PRINT_JOB, document=PDF)[0] == 403
    assert len(printer.received) == 1


ROW = "  0: {} {} {} 00000000:00000000 00:00000000 00000000 {:>5} 0 {} 1 0000000000000000 20 4 30 10 -1\n"
US, HELPER = "0100007F:C001", "0100007F:2221"


@pytest.mark.parametrize(
    ("row", "user"),
    [
        ((US, HELPER, "01", 1000, 77), 1000),
        ((US, HELPER, "06", 0, 0), None),  # hung up: listed as root's, whoever it was
        ((US, HELPER, "04", 0, 0), None),
        ((US, HELPER, "01", 0, 0), None),
        (("0200007F:C001", HELPER, "01", 0, 77), None),  # the same port at another address
        ((US, "0200007F:2221", "01", 0, 77), None),
    ],
)
def test_only_a_live_connection_tells_who_is_there(tmp_path, monkeypatch, row, user):
    table = tmp_path / "tcp"
    table.write_text("  sl  local_address rem_address   st\n" + ROW.format(*row))
    monkeypatch.setattr(server, "CONNECTIONS", table)
    assert server._user_of(("127.0.0.1", 0xC001), ("127.0.0.1", 0x2221)) == user
