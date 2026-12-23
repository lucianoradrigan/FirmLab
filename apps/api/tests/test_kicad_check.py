"""ERC/DRC of uploaded projects, against the course's reference projects and hostile archives."""
import io
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from firmlab_api import kicad_check, settings
from firmlab_api.main import app

KICAD = settings.REPO / "packs" / "courses" / "pcb-v12" / "kicad"
client = TestClient(app)


def project_zip(name: str) -> bytes:
    return (KICAD / name / "views" / f"{name}.zip").read_bytes()


def make_zip(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for path, data in files.items():
            z.writestr(path, data)
    return buf.getvalue()


@pytest.mark.kicad
def test_the_reference_shield_passes_erc_and_drc():
    r = client.post("/api/kicad/check", files={"file": ("shield.zip", project_zip("devkitc-shield"), "application/zip")})
    assert r.status_code == 200, r.text
    report = r.json()
    assert report["project"] == "devkitc-shield"
    assert report["kicad"].startswith("10.")
    assert report["erc"]["ran"] and report["erc"]["errors"] == 0 and report["erc"]["warnings"] == 0
    assert report["drc"]["ran"] and report["drc"]["parity"]
    assert report["drc"]["errors"] == 0 and report["drc"]["warnings"] == 0


@pytest.mark.kicad
def test_drc_finds_the_known_clearance_error():
    r = client.post("/api/kicad/check", files={"file": ("bad.zip", project_zip("devkitc-shield-drc-error"), "application/zip")})
    report = r.json()
    assert report["erc"]["errors"] == 0
    errors = [v for v in report["drc"]["violations"] if v["severity"] == "error"]
    assert [v["type"] for v in errors] == ["clearance"]
    described = " ".join(i["description"] for i in errors[0]["items"])
    assert "I2C_SCL" in described and "I2C_SDA" in described
    assert "0.1000 mm" in errors[0]["description"]


@pytest.mark.kicad
def test_a_board_alone_gets_drc_without_parity():
    data = make_zip({"b/x.kicad_pcb": (KICAD / "devkitc-shield" / "devkitc-shield.kicad_pcb").read_bytes()})
    report = kicad_check.check_archive(data)
    assert report["erc"] == {"ran": False}
    assert report["drc"]["ran"] and report["drc"]["parity"] is False


@pytest.mark.parametrize(
    ("files", "reason"),
    [
        ({"../evil.kicad_pcb": b"x"}, "unsafe_path"),
        ({"/abs.kicad_pcb": b"x"}, "unsafe_path"),
        ({"notes.txt": b"no project"}, "no_project"),
        ({"a/a.kicad_pro": b"{}", "b/b.kicad_pro": b"{}"}, "several_projects"),
    ],
)
def test_refuses_unsafe_or_empty_archives(files, reason):
    with pytest.raises(kicad_check.ProjectError, match=reason):
        kicad_check.check_archive(make_zip(files))


def test_refuses_what_is_not_a_zip_or_too_big(monkeypatch):
    r = client.post("/api/kicad/check", files={"file": ("x.zip", b"not a zip", "application/zip")})
    assert r.status_code == 422 and r.json()["detail"] == "not_zip"
    monkeypatch.setattr(settings, "MAX_ENTRIES", 3)
    with pytest.raises(kicad_check.ProjectError, match="too_many_files"):
        kicad_check.check_archive(make_zip({f"f{i}.txt": b"" for i in range(5)}))


def test_skips_files_kicad_does_not_need(tmp_path: Path):
    kept = kicad_check.safe_unpack(make_zip({"p/p.kicad_pcb": b"(kicad_pcb)", "p/run.sh": b"rm -rf /"}), tmp_path)
    assert kept == ["p/p.kicad_pcb"]
    assert not (tmp_path / "p" / "run.sh").exists()
