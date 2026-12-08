"""ERC and DRC of an uploaded KiCad project, with kicad-cli (the same checks as the KiCad GUI).

The archive is untrusted: it is unpacked under limits (size, entry count, no absolute or
parent paths, no links) into a private temporary folder, and KiCad runs on it with a timeout.
"""
from __future__ import annotations

import json
import shutil
import stat
import subprocess
import tempfile
import time
import zipfile
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

from . import settings

ALLOWED_SUFFIXES = {
    ".kicad_pro", ".kicad_sch", ".kicad_pcb", ".kicad_sym", ".kicad_mod", ".kicad_dru", ".kicad_prl",
    ".kicad_wks", ".step", ".stp", ".wrl", ".txt", ".md", ".csv", ".json", ".pdf", ".png", ".jpg", ".svg",
}
TABLES = {"sym-lib-table", "fp-lib-table"}


class ProjectError(ValueError):
    """The upload is not a project this service can check (the message says why)."""


@dataclass(frozen=True)
class Project:
    root: Path
    name: str
    schematic: Path | None
    board: Path | None


def safe_unpack(data: bytes, into: Path) -> list[str]:
    """Unpack a ZIP within the limits; returns the files kept. Raises ProjectError otherwise."""
    if len(data) > settings.MAX_UPLOAD:
        raise ProjectError("too_large")
    try:
        archive = zipfile.ZipFile(_bytes_file(data))
    except zipfile.BadZipFile as e:
        raise ProjectError("not_zip") from e
    infos = archive.infolist()
    if len(infos) > settings.MAX_ENTRIES:
        raise ProjectError("too_many_files")
    if sum(i.file_size for i in infos) > settings.MAX_UNPACKED:
        raise ProjectError("too_large")
    kept: list[str] = []
    for info in infos:
        if info.is_dir():
            continue
        name = PurePosixPath(info.filename.replace("\\", "/"))
        if name.is_absolute() or ".." in name.parts or any(p.startswith("~") for p in name.parts):
            raise ProjectError("unsafe_path")
        if stat.S_ISLNK(info.external_attr >> 16):
            raise ProjectError("unsafe_path")
        if name.parts and name.parts[0] == "__MACOSX":
            continue
        if name.suffix.lower() not in ALLOWED_SUFFIXES and name.name not in TABLES:
            continue
        target = into.joinpath(*name.parts)
        target.parent.mkdir(parents=True, exist_ok=True)
        with archive.open(info) as src, open(target, "wb") as dst:
            shutil.copyfileobj(src, dst, length=1 << 16)
        kept.append(str(name))
    return kept


def _bytes_file(data: bytes):
    import io

    return io.BytesIO(data)


def find_project(root: Path) -> Project:
    """The one KiCad project in the folder: its .kicad_pro, else a lone board or schematic."""
    pros = sorted(root.rglob("*.kicad_pro"))
    if len(pros) > 1:
        raise ProjectError("several_projects")
    if pros:
        base = pros[0].with_suffix("")
        sch, pcb = base.with_suffix(".kicad_sch"), base.with_suffix(".kicad_pcb")
        return Project(pros[0].parent, base.name, sch if sch.exists() else None, pcb if pcb.exists() else None)
    boards, schematics = sorted(root.rglob("*.kicad_pcb")), sorted(root.rglob("*.kicad_sch"))
    if len(boards) == 1:
        return Project(boards[0].parent, boards[0].stem, None, boards[0])
    if len(schematics) == 1:
        return Project(schematics[0].parent, schematics[0].stem, schematics[0], None)
    raise ProjectError("no_project")


def _run(args: list[str], cwd: Path) -> None:
    try:
        subprocess.run(args, cwd=cwd, capture_output=True, timeout=settings.KICAD_TIMEOUT, check=False)
    except subprocess.TimeoutExpired as e:
        raise ProjectError("timeout") from e


def _item(item: dict) -> dict:
    out = {"description": item.get("description", "")}
    pos = item.get("pos")
    if isinstance(pos, dict):
        out["x"], out["y"] = pos.get("x"), pos.get("y")
    return out


def _violation(v: dict, group: str) -> dict:
    return {
        "group": group,
        "severity": v.get("severity", "error"),
        "type": v.get("type", ""),
        "description": v.get("description", ""),
        "items": [_item(i) for i in v.get("items", [])],
    }


def _summary(violations: list[dict]) -> dict:
    return {
        "ran": True,
        "errors": sum(v["severity"] == "error" for v in violations),
        "warnings": sum(v["severity"] == "warning" for v in violations),
        "violations": violations,
    }


def erc(project: Project, out: Path) -> dict:
    if not project.schematic:
        return {"ran": False}
    report = out / "erc.json"
    _run(["kicad-cli", "sch", "erc", "--format", "json", "--severity-all", "-o", str(report), str(project.schematic)],
         project.root)
    if not report.exists():
        raise ProjectError("kicad_failed")
    data = json.loads(report.read_text())
    violations = [_violation(v, "erc") for sheet in data.get("sheets", []) for v in sheet.get("violations", [])]
    return _summary(violations)


def drc(project: Project, out: Path) -> dict:
    if not project.board:
        return {"ran": False}
    report = out / "drc.json"
    args = ["kicad-cli", "pcb", "drc", "--format", "json", "--severity-all", "-o", str(report)]
    if project.schematic:
        args.append("--schematic-parity")
    _run([*args, str(project.board)], project.root)
    if not report.exists():
        raise ProjectError("kicad_failed")
    data = json.loads(report.read_text())
    violations = (
        [_violation(v, "drc") for v in data.get("violations", [])]
        + [_violation(v, "unconnected") for v in data.get("unconnected_items", [])]
        + [_violation(v, "parity") for v in data.get("schematic_parity", [])]
    )
    return {**_summary(violations), "parity": bool(project.schematic)}


def kicad_version() -> str:
    try:
        return subprocess.run(["kicad-cli", "version"], capture_output=True, text=True, timeout=30).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return "unknown"


def check_archive(data: bytes) -> dict:
    """The whole check: unpack, find the project, ERC, DRC. Nothing is kept afterwards."""
    started = time.monotonic()
    with tempfile.TemporaryDirectory(prefix="kicad-check-") as tmp:
        root, out = Path(tmp) / "project", Path(tmp) / "reports"
        root.mkdir()
        out.mkdir()
        files = safe_unpack(data, root)
        project = find_project(root)
        result = {
            "project": project.name,
            "files": len(files),
            "kicad": kicad_version(),
            "erc": erc(project, out),
            "drc": drc(project, out),
        }
    result["ms"] = round((time.monotonic() - started) * 1000)
    return result
