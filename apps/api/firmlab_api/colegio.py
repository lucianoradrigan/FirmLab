"""Etapa 24: the Colegio section on the server: the section fixed for the course and who is a
teacher. The solutions of the challenges are in the public repository and in the guide's bundle:
the teacher role hides them in the interface, it does not protect them (docs/colegio.md)."""

from __future__ import annotations

from . import settings

SECTIONS = ("colegio", "universidad")


def fixed_section() -> str | None:
    """The section fixed for the whole course (FIRMLAB_SECCION), or None when each student chooses."""
    return settings.FIRMLAB_SECCION if settings.FIRMLAB_SECCION in SECTIONS else None


def lipo() -> bool:
    """T2c.3: whether the course allows the LiPo kit in Colegio (FIRMLAB_LIPO), from the server only."""
    return settings.FIRMLAB_LIPO in ("si", "sí", "yes", "true", "1", "on")


def teachers_rule() -> str:
    """"open": anyone may turn on teacher mode; "login": only the teacher groups of the login."""
    rule = settings.FIRMLAB_DOCENTES.strip()
    return "open" if rule in ("", "open") else "login"


def is_teacher(groups_header: str | None) -> bool:
    rule = settings.FIRMLAB_DOCENTES.strip()
    if rule in ("", "open"):
        return True
    if rule == "off":
        return False
    allowed = {g.strip() for g in rule.split(",") if g.strip()}
    mine = {g.strip() for g in (groups_header or "").split(",") if g.strip()}
    return bool(allowed & mine)


def info(groups_header: str | None) -> dict:
    return {"section": fixed_section(), "teachers": teachers_rule(), "teacher": is_teacher(groups_header)}
