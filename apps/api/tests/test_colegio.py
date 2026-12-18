"""Etapa 24: the Colegio section on the server."""

import pytest
from fastapi.testclient import TestClient

from firmlab_api import settings
from firmlab_api.main import app

client = TestClient(app)


@pytest.fixture(autouse=True)
def _defaults(monkeypatch):
    monkeypatch.setattr(settings, "FIRMLAB_SECCION", "")
    monkeypatch.setattr(settings, "FIRMLAB_DOCENTES", "open")


def test_without_login_anyone_may_turn_on_teacher_mode():
    assert client.get("/api/colegio").json() == {"section": None, "teachers": "open", "teacher": True}


def test_with_login_only_the_teacher_groups_are_teachers(monkeypatch):
    monkeypatch.setattr(settings, "FIRMLAB_DOCENTES", "docentes, admins")
    student = client.get("/api/colegio", headers={"X-Auth-Request-Groups": "alumnos"}).json()
    teacher = client.get("/api/colegio", headers={"X-Auth-Request-Groups": "alumnos,docentes"}).json()
    assert student == {"section": None, "teachers": "login", "teacher": False}
    assert teacher["teacher"] is True
    assert client.get("/api/colegio").json()["teacher"] is False


def test_the_fixed_section(monkeypatch):
    monkeypatch.setattr(settings, "FIRMLAB_SECCION", "colegio")
    assert client.get("/api/colegio").json()["section"] == "colegio"
    monkeypatch.setattr(settings, "FIRMLAB_SECCION", "escuela")
    assert client.get("/api/colegio").json()["section"] is None
