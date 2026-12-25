import http.client
import json
import threading

import pytest

from pen_printer import server as helper_server
from pen_printer import spool
from pen_printer.server import make_server

JOB = "20261224-101500-abc123"


@pytest.fixture
def get(tmp_path):
    app, jobs = tmp_path / "app", tmp_path / "jobs"
    (app / "assets").mkdir(parents=True)
    (jobs / JOB).mkdir(parents=True)
    (app / "index.html").write_text("app")
    (app / "assets" / "a.wasm").write_bytes(b"\0asm")
    (jobs / JOB / "job.json").write_text("{}")
    (jobs / JOB / "page-1.kgz").write_bytes(b"PK")
    (jobs / JOB / "source.pdf").write_bytes(b"%PDF")
    (tmp_path / "secret").write_text("no")
    server = make_server(app, jobs, port=0)
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()

    def request(path, method="GET", **headers):
        c = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        c.putrequest(method, path, skip_host=True)
        for k, v in {"Host": f"127.0.0.1:{port}", **headers}.items():
            c.putheader(k, v)
        c.endheaders()
        r = c.getresponse()
        r.body = r.read()
        return r

    yield request
    server.shutdown()
    server.server_close()


def test_listens_on_this_computer_only(tmp_path):
    s = make_server(tmp_path, tmp_path, port=0)
    assert s.server_address[0] == "127.0.0.1"
    s.server_close()


def test_serves_job_and_app(get):
    assert get(f"/print-jobs/{JOB}/job.json").status == 200
    assert get(f"/print-jobs/{JOB}/page-1.kgz").body == b"PK"
    assert get("/").body == b"app" and get(f"/?print={JOB}").body == b"app"
    wasm = get("/assets/a.wasm")
    assert (wasm.status, wasm.getheader("Content-Type")) == (200, "application/wasm")


def test_a_print_being_converted_says_how_far_it_is(get, monkeypatch):
    other = "20260101-000000-cccccc"
    assert get(f"/print-jobs/{other}/job.json").status == 404
    monkeypatch.setitem(spool.converting, other, (2, 4))
    answer = get(f"/print-jobs/{other}/job.json")
    assert answer.status == 202 and json.loads(answer.body) == {"page": 2, "pages": 4}


def test_rejects_foreign(get):
    assert get("/", Host="evil.example").status == 403
    assert get(f"/print-jobs/{JOB}/job.json", Origin="https://evil.example").status == 403
    assert get("/", method="POST").status == 404


@pytest.mark.parametrize(
    "path",
    [
        "/print-jobs/../../secret",
        "/print-jobs/%2e%2e/%2e%2e/secret",
        "/..%2fsecret",
        "/%2e%2e/secret",
        "/..%5csecret",
        "/C:/Windows/win.ini",
        "/print-jobs/nope/job.json",
        f"/print-jobs/{JOB}/source.pdf",
        f"/print-jobs/{JOB}/",
        "/assets/",
    ],
)
def test_no_traversal(get, path):
    assert get(path).status == 404


@pytest.mark.skipif(not helper_server.CONNECTIONS.exists(), reason="Linux only")
def test_other_users_of_the_computer_cannot_read_prints(get, monkeypatch):
    assert get(f"/print-jobs/{JOB}/page-1.kgz").status == 200  # asked by ourselves
    monkeypatch.setattr(helper_server, "ALLOWED_USERS", {54321})
    assert get(f"/print-jobs/{JOB}/page-1.kgz").status == 403
    assert get("/").status == 403
