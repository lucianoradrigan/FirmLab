"""Board kits through the API: the shared cases, hostile archives, the whole add/list/delete cycle."""
import io
import json
import stat
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from embedded_ia_api import settings
from embedded_ia_api.boards import kit as kitlib
from embedded_ia_api.boards import store
from embedded_ia_api.main import app

TEMPLATE = settings.REPO / "packs" / "boards" / "_template"
CASES = json.loads((settings.REPO / "packages" / "pack-schema" / "fixtures" / "kit-cases.json").read_text())["cases"]
MCUS = kitlib.load_mcus(settings.REPO / "packs" / "mcus")
client = TestClient(app)


@pytest.fixture(autouse=True)
def boards_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "BOARDS_DIR", tmp_path / "boards")
    monkeypatch.setattr(settings, "BOARDS_EDITORS", "open")
    return tmp_path / "boards"


def merge(base: dict, patch: dict) -> dict:
    out = dict(base)
    for k, v in patch.items():
        if v is None:
            out.pop(k, None)
        elif isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = merge(out[k], v)
        else:
            out[k] = v
    return out


def case_pins(case: dict) -> str:
    if "pinsCsv" in case:
        return case["pinsCsv"]
    lines = (TEMPLATE / "pins.csv").read_text().split("\n")
    for old, new in case.get("pins", []):
        i = next(i for i, line in enumerate(lines) if line.startswith(old))
        lines = [l for j, l in enumerate(lines) if j != i] if new == "" else [*lines[:i], new + lines[i][len(old):], *lines[i + 1:]]
    return "\n".join(lines)


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_shared_kit_cases_give_the_same_verdict_as_the_web(case):
    board = merge(json.loads((TEMPLATE / "board.json").read_text()), case.get("board", {}))
    files = case.get("files", {"images/top.svg": {"size": (TEMPLATE / "images" / "top.svg").stat().st_size}})
    report = kitlib.validate(board, case_pins(case), files, MCUS, {"esp32-s3-devkitc1", "nucleo-g474re"})
    assert sorted({i.code for i in report.issues}) == sorted(case["expect"]), [i.message for i in report.issues]
    if "level" in case:
        assert report.level == case["level"]
    assert all(i.step == "pins" for i in report.issues if i.line is not None)


def template_files() -> dict[str, bytes]:
    return {str(p.relative_to(TEMPLATE).as_posix()): p.read_bytes() for p in TEMPLATE.rglob("*")
            if p.is_file() and p.name not in ("pins-template.csv", "README.md")}


def make_zip(files: dict[str, bytes], prefix: str = "") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for path, data in files.items():
            z.writestr(prefix + path, data)
    return buf.getvalue()


def post(data: bytes, **headers):
    return client.post("/api/boards", files={"file": ("kit.zip", data, "application/zip")}, headers=headers)


def test_add_list_serve_and_delete_the_template(boards_dir):
    r = post(make_zip(template_files(), prefix="my-kit/"))
    assert r.status_code == 201, r.text
    assert r.json()["level"] == "emulated"
    listed = client.get("/api/boards").json()
    assert [b["id"] for b in listed["boards"]] == ["example-sensor-node"] and listed["canEdit"] is True
    assert listed["boards"][0]["files"] == ["images/top.svg"]
    pic = client.get("/api/boards/example-sensor-node/files/images/top.svg")
    assert pic.status_code == 200 and "sandbox" in pic.headers["content-security-policy"]
    # The same id twice is refused; packs' ids too.
    assert post(make_zip(template_files())).status_code == 422
    assert client.delete("/api/boards/example-sensor-node").status_code == 204
    assert client.get("/api/boards").json()["boards"] == []
    assert not any(boards_dir.iterdir())


def test_an_invalid_kit_says_what_is_wrong_and_where():
    files = template_files()
    files["pins.csv"] = files["pins.csv"].replace(b"BTN,GPIO4,", b"BTN,GPIO22,")
    r = post(make_zip(files))
    assert r.status_code == 422
    (issue,) = r.json()["issues"]
    assert (issue["code"], issue["step"], issue["line"]) == ("pin-unknown-mcu-pin", "pins", 4)


@pytest.mark.parametrize("name, files, detail", [
    ("zip slip", {"../evil.json": b"{}"}, "unsafe_path"),
    ("absolute path", {"/etc/board.json": b"{}"}, "unsafe_path"),
    ("an executable", {"board.json": b"{}", "run.sh": b"#!/bin/sh"}, "file_type"),
    ("no board.json", {"pins.csv": b"header"}, "no_board_json"),
])
def test_hostile_archives_are_refused_before_anything_is_written(boards_dir, name, files, detail):
    r = post(make_zip(files))
    assert r.status_code == 422 and r.json()["detail"] == detail, name
    assert not boards_dir.exists() or not any(boards_dir.iterdir())


def test_not_a_zip_and_symlinks_are_refused():
    assert post(b"not a zip").json()["detail"] == "not_zip"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        info = zipfile.ZipInfo("board.json")
        info.external_attr = (stat.S_IFLNK | 0o777) << 16
        z.writestr(info, "/etc/passwd")
    assert post(buf.getvalue()).json()["detail"] == "unsafe_path"


def test_an_svg_with_a_script_is_refused():
    files = template_files()
    files["images/top.svg"] = files["images/top.svg"].replace(b"</svg>", b"<script>alert(1)</script></svg>")
    r = post(make_zip(files))
    assert r.status_code == 422 and "svg-unsafe" in [i["code"] for i in r.json()["issues"]]


def test_a_small_png_is_measured_on_the_server():
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (640, 400), "white").save(buf, "PNG")
    files = template_files()
    del files["images/top.svg"]
    files["images/top.png"] = buf.getvalue()
    board = json.loads(files["board.json"])
    board["images"]["top"]["file"] = "images/top.png"
    files["board.json"] = json.dumps(board).encode()
    r = post(make_zip(files))
    assert [i["code"] for i in r.json()["issues"]] == ["image-too-small"]


def test_files_stay_inside_their_board(boards_dir):
    assert post(make_zip(template_files())).status_code == 201
    (boards_dir / "secret.json").write_text("{}")
    for path in ("../secret.json", "meta.json", "..%2Fsecret.json"):
        assert client.get(f"/api/boards/example-sensor-node/files/{path}").status_code == 404, path


def test_who_may_add_boards(monkeypatch):
    monkeypatch.setattr(settings, "BOARDS_EDITORS", "off")
    assert post(make_zip(template_files())).status_code == 403
    assert client.get("/api/boards").json()["canEdit"] is False
    monkeypatch.setattr(settings, "BOARDS_EDITORS", "teachers,admins")
    assert post(make_zip(template_files()), **{"X-Auth-Request-Groups": "students"}).status_code == 403
    assert post(make_zip(template_files()), **{"X-Auth-Request-Groups": "students,teachers"}).status_code == 201
    assert client.delete("/api/boards/example-sensor-node").status_code == 403


def test_a_step_model_is_converted_to_glb(boards_dir):
    steps = sorted(Path(settings.MODELS / "Button_Switch_THT.3dshapes").glob("*.step"))
    if not steps:
        pytest.skip("KiCad's 3D models are not installed")
    files = template_files()
    files["model.step"] = steps[0].read_bytes()
    board = json.loads(files["board.json"])
    board["model"] = {"file": "model.step", "license": "CC-BY-SA-4.0"}
    files["board.json"] = json.dumps(board).encode()
    r = post(make_zip(files))
    assert r.status_code == 201, r.text
    assert "model.glb" in r.json()["files"]
    assert client.get("/api/boards/example-sensor-node/files/model.glb").content[:4] == b"glTF"
