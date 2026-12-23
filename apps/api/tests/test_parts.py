"""The guided part search, end to end with the BMI270: the six steps from a name to KiCad."""
import io
import subprocess
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from firmlab_api.main import app
from firmlab_api.parts import index

client = TestClient(app)
LGA14 = ("Package_LGA", "Bosch_LGA-14_3x2.5mm_P0.5mm")


def test_search_ranks_by_name_and_needs_every_word():
    entry = {"name": "R_0805_2012Metric", "keywords": "resistor", "description": "Resistor SMD 0805"}
    assert index.score(entry, ["r0805"]) > index.score(entry, ["resistor"]) > 0
    assert index.score(entry, ["resistor", "capacitor"]) == 0


@pytest.mark.kicad
def test_bmi270_from_search_to_project(tmp_path: Path):
    # 1. Search: the curated pack first, KiCad's Bosch LGA-14 footprint among the footprints.
    found = client.get("/api/parts/search", params={"q": "BMI270"}).json()
    assert [c["id"] for c in found["components"]] == ["bmi270"]
    assert found["links"][0]["url"] == "https://www.snapeda.com/search/?q=BMI270"
    comp = found["components"][0]
    lib, name = comp["package"]["kicadFootprint"].split(":")
    assert (lib, name) == LGA14

    # 2. Datasheet: where to look, and the link to Bosch's PDF.
    assert comp["datasheet"]["url"].startswith("https://www.bosch-sensortec.com/")
    assert {f["what"] for f in comp["datasheet"]["find"]} >= {"pinout", "landPattern"}

    # 3. Symbol: KiCad has none for the BMI270; its related BMI160 has the same pin numbers and names.
    assert not [s for s in found["symbols"] if s["name"] == "BMI270"]
    related = client.get("/api/parts/symbol/Sensor_Motion/BMI160").json()
    assert {(p["number"], p["name"]) for p in related["pinList"]} == {(str(p["number"]), p["name"]) for p in comp["pins"]}
    svg = client.get("/api/parts/component/bmi270/symbol/svg")
    assert svg.status_code == 200 and "<svg" in svg.text

    # 4. Audit: the footprint's numbers against the datasheet's.
    fp = client.get(f"/api/parts/footprint/{lib}/{name}").json()
    assert fp["padCount"] == comp["package"]["pins"] == 14
    assert abs(fp["pitch"] - comp["package"]["pitch"]) < 0.01
    assert fp["smd"] and fp["pad1"] and fp["courtyard"]
    assert all(p["paste"] and p["mask"] for p in fp["pads"])

    # 5. Add to the project: a library KiCad loads, wired through ${KIPRJMOD}.
    r = client.post("/api/parts/project-library", json={
        "symbol": {"component": "bmi270"}, "footprint": {"lib": lib, "name": name}, "nickname": "sensors"})
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.content))
    z.extractall(tmp_path)
    assert "${KIPRJMOD}/libs/sensors.kicad_sym" in (tmp_path / "sym-lib-table").read_text()
    assert "${KIPRJMOD}/libs/sensors.pretty" in (tmp_path / "fp-lib-table").read_text()
    sym = (tmp_path / "libs" / "sensors.kicad_sym").read_text()
    assert '(property "Footprint" "sensors:Bosch_LGA-14_3x2.5mm_P0.5mm"' in sym
    mod = (tmp_path / "libs" / "sensors.pretty" / f"{name}.kicad_mod").read_text()
    models = sorted(p.name for p in (tmp_path / "libs" / "3d").iterdir())
    assert models and f"${{KIPRJMOD}}/libs/3d/{models[0]}" in mod
    out = tmp_path / "svg"
    subprocess.run(["kicad-cli", "sym", "export", "svg", "-s", "BMI270", "-o", str(out), str(tmp_path / "libs" / "sensors.kicad_sym")],
                   check=True, capture_output=True)
    assert list(out.glob("*.svg"))
    import pcbnew
    loaded = pcbnew.FootprintLoad(str(tmp_path / "libs" / "sensors.pretty"), name)
    assert len({p.GetNumber() for p in loaded.Pads()}) == 14

    # 6. The 3D model, as GLB for the viewer.
    glb = client.get(f"/api/parts/footprint/{lib}/{name}/glb")
    assert glb.status_code == 200 and glb.content[:4] == b"glTF"


@pytest.mark.kicad
def test_official_symbols_and_their_footprints():
    r = client.get("/api/parts/symbol/Device/R").json()
    assert [p["number"] for p in r["pinList"]] == ["1", "2"]
    assert r["footprints"], "Device:R's filters match the resistor footprints"
    assert client.get("/api/parts/symbol/Device/NoSuchThing").status_code == 404
    assert client.get("/api/parts/footprint/..%2F..%2Fetc/passwd").status_code in (404, 422)
