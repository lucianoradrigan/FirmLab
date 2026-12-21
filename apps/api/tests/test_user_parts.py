"""Parts added from the platform: the shared cases (fixtures/user-part-cases.json) and the add/list/delete cycle."""
import json

import pytest
from fastapi.testclient import TestClient

from firmlab_api import settings, user_parts
from firmlab_api.main import app

FIXTURES = json.loads((settings.REPO / "packages" / "pack-schema" / "fixtures" / "user-part-cases.json").read_text())
client = TestClient(app)


@pytest.fixture(autouse=True)
def parts_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "USER_PARTS_DIR", tmp_path / "parts")
    monkeypatch.setattr(settings, "BOARDS_EDITORS", "open")
    return tmp_path / "parts"


def patched(case: dict) -> dict:
    out = {**FIXTURES["base"], **case["patch"]}
    for k in case.get("remove", []):
        out.pop(k, None)
    return out


@pytest.mark.parametrize("case", FIXTURES["cases"], ids=[c["name"] for c in FIXTURES["cases"]])
def test_shared_cases(case):
    issues = user_parts.check(patched(case), set(FIXTURES["taken"]))
    assert sorted({i["code"] for i in issues}) == sorted(set(case["expect"]))


def test_add_list_delete():
    part = FIXTURES["base"]
    assert client.get("/api/user-parts").json() == {"parts": [], "canEdit": True}
    r = client.post("/api/user-parts", content=json.dumps(part))
    assert r.status_code == 201 and r.json()["id"] == part["id"]
    assert [p["id"] for p in client.get("/api/user-parts").json()["parts"]] == [part["id"]]
    # the same id again is taken; a course part's id too
    r = client.post("/api/user-parts", content=json.dumps(part))
    assert r.status_code == 422 and r.json()["issues"][0]["code"] == "id_taken"
    r = client.post("/api/user-parts", content=json.dumps({**part, "id": "bme688"}))
    assert r.status_code == 422 and r.json()["issues"][0]["code"] == "id_taken"
    assert client.delete(f"/api/user-parts/{part['id']}").status_code == 204
    assert client.get("/api/user-parts").json()["parts"] == []
    assert client.delete(f"/api/user-parts/{part['id']}").status_code == 404


def test_refuses_what_is_not_a_part(parts_dir):
    assert client.post("/api/user-parts", content=b"not json").status_code == 422
    assert client.post("/api/user-parts", content=b"x" * (user_parts.MAX_BYTES + 1)).status_code == 413
    assert client.delete("/api/user-parts/..%2Fsecret").status_code in (404, 422)
    assert not parts_dir.exists() or list(parts_dir.iterdir()) == []


def test_read_only_when_editors_are_off(monkeypatch):
    monkeypatch.setattr(settings, "BOARDS_EDITORS", "off")
    assert client.get("/api/user-parts").json()["canEdit"] is False
    assert client.post("/api/user-parts", content=json.dumps(FIXTURES["base"])).status_code == 403
