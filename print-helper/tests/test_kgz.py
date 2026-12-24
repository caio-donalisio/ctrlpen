import json
import zipfile

from pen_printer.convert import Page
from pen_printer.kgz import element, write_kgz


def test_kgz_layout(tmp_path):
    e = element("raster", {"imageId": "abc"}, x=1, y=2)
    out = tmp_path / "p.kgz"
    write_kgz(Page(210, 297, [e], {"abc": b"\x89PNG"}, []), "My print", out)
    with zipfile.ZipFile(out) as z:
        assert sorted(z.namelist()) == ["document.json", "images/abc.png"]
        doc = json.loads(z.read("document.json"))
    assert doc["kind"] == "kurvengefahr/document" and doc["schemaVersion"] == 10
    assert doc["document"]["name"] == "My print"
    assert doc["document"]["elements"][0]["transform"] == {"x": 1, "y": 2, "rotation": 0, "scaleX": 1, "scaleY": 1}
