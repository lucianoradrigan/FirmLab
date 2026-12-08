"""Boards added through the API: unpacked, checked, converted and kept outside the git tree.

Each board lives in BOARDS_DIR/<id>/ as its kit (board.json, pins.csv and the files board.json
names), plus meta.json (level, when it was added). Uploads are untrusted: size and entry limits,
no paths out of the folder, no links, only the file types a kit can have, SVGs without scripts,
and nothing is ever executed. A STEP or WRL model is converted to GLB with KiCad.
"""
from __future__ import annotations

import io
import json
import re
import shutil
import stat
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path, PurePosixPath

from .. import settings
from . import kit as kitlib

KIT_EXTENSIONS = {"json", "csv", *kitlib.IMAGE_EXT, *kitlib.MODEL_EXT, *kitlib.DOCUMENT_EXT}
MAX_ENTRIES = 60
# The proxy (infra/deploy/Caddyfile) stops bodies at 25 MB.
MAX_UPLOAD = 25 * 1024 * 1024
SVG_UNSAFE = re.compile(rb"<\s*script|javascript:|<\s*foreignObject|\son[a-z]+\s*=|<\s*!ENTITY", re.IGNORECASE)


class KitError(ValueError):
    """The upload is not a kit at all (not a ZIP, unsafe, too large): no issues list to show."""


def boards_dir() -> Path:
    path = settings.BOARDS_DIR
    path.mkdir(parents=True, exist_ok=True)
    return path


def pack_ids() -> set[str]:
    root = settings.REPO / "packs" / "boards"
    return {p.parent.name for p in root.glob("*/board.json") if not p.parent.name.startswith("_")}


def mcus() -> dict[str, dict]:
    return kitlib.load_mcus(settings.REPO / "packs" / "mcus")


def unpack(data: bytes) -> dict[str, bytes]:
    """The kit's files by their path in the kit. A single top folder (kit/board.json) is removed."""
    if len(data) > MAX_UPLOAD:
        raise KitError("too_large")
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile as e:
        raise KitError("not_zip") from e
    infos = [i for i in archive.infolist() if not i.is_dir()]
    if len(infos) > MAX_ENTRIES:
        raise KitError("too_many_files")
    if sum(i.file_size for i in infos) > kitlib.KIT_BYTES:
        raise KitError("too_large")
    files: dict[str, bytes] = {}
    for info in infos:
        name = PurePosixPath(info.filename.replace("\\", "/"))
        if name.is_absolute() or ".." in name.parts or any(p.startswith("~") for p in name.parts):
            raise KitError("unsafe_path")
        if stat.S_ISLNK(info.external_attr >> 16):
            raise KitError("unsafe_path")
        if name.parts[0] == "__MACOSX" or name.name.startswith("."):
            continue
        if name.suffix.lower().lstrip(".") not in KIT_EXTENSIONS:
            raise KitError("file_type")
        with archive.open(info) as src:
            content = src.read(kitlib.KIT_BYTES + 1)
        if len(content) != info.file_size:
            raise KitError("too_large")
        files[str(name)] = content
    roots = {PurePosixPath(p).parts[0] for p in files}
    if "board.json" not in files and len(roots) == 1:
        root = roots.pop()
        files = {str(PurePosixPath(*PurePosixPath(p).parts[1:])): b for p, b in files.items() if len(PurePosixPath(p).parts) > 1}
    if "board.json" not in files:
        raise KitError("no_board_json")
    return files


def measure(path: str, content: bytes) -> dict:
    """What the checks need to know about a file: its size and, for a raster picture, its pixels."""
    out: dict = {"size": len(content)}
    ext = path.lower().rsplit(".", 1)[-1]
    if ext in ("png", "jpg", "jpeg"):
        from PIL import Image  # in the kicad-worker image

        try:
            with Image.open(io.BytesIO(content)) as img:
                out["width"], out["height"] = img.size
        except Exception:  # noqa: BLE001 - any unreadable picture is "too small" (0 px)
            out["width"] = out["height"] = 0
    return out


def check(files: dict[str, bytes], taken: set[str]) -> tuple[kitlib.Report, list[kitlib.Issue]]:
    """The kit's report, plus the server-only problems (unsafe SVG, unreadable board.json)."""
    extra: list[kitlib.Issue] = []
    try:
        board = json.loads(files["board.json"].decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        board = None
        extra.append(kitlib.Issue("basics", "board-json", "board.json", "board.json is not valid JSON"))
    pins = files.get("pins.csv", b"").decode("utf-8", errors="replace")
    others = {p: measure(p, b) for p, b in files.items() if p not in ("board.json", "pins.csv")}
    for path, content in files.items():
        if path.lower().endswith(".svg") and SVG_UNSAFE.search(content):
            extra.append(kitlib.Issue(kitlib.step_of("images"), "svg-unsafe", path, f"{path} contains scripts or event handlers", params={"file": path}))
    report = kitlib.validate(board, pins, others, mcus(), taken)
    return report, extra


def convert_model(src: Path, dims: dict) -> Path:
    """A STEP or WRL model as GLB: KiCad places it on a board of the kit's size and exports it."""
    import pcbnew  # in the kicad-worker image

    out = src.with_suffix(".glb")
    with tempfile.TemporaryDirectory() as tmp:
        board_path = Path(tmp) / "kit.kicad_pcb"
        board = pcbnew.NewBoard(str(board_path))
        fp = pcbnew.FOOTPRINT(board)
        model = pcbnew.FP_3DMODEL()
        model.m_Filename = str(src)
        fp.Add3DModel(model)
        board.Add(fp)
        rect = pcbnew.PCB_SHAPE(board)
        rect.SetShape(pcbnew.SHAPE_T_RECT)
        rect.SetStart(pcbnew.VECTOR2I(0, 0))
        rect.SetEnd(pcbnew.VECTOR2I(pcbnew.FromMM(dims["width"]), pcbnew.FromMM(dims["height"])))
        rect.SetLayer(pcbnew.Edge_Cuts)
        board.Add(rect)
        pcbnew.SaveBoard(str(board_path), board)
        subprocess.run(["kicad-cli", "pcb", "export", "glb", "-f", "-o", str(out), str(board_path)],
                       capture_output=True, timeout=settings.KICAD_TIMEOUT)
    if not out.exists():
        raise KitError("model_convert_failed")
    return out


def save(files: dict[str, bytes], report: kitlib.Report) -> dict:
    """Write a checked kit atomically; the id must still be free."""
    assert report.kit is not None and report.level is not None
    root = boards_dir()
    target = root / report.kit["id"]
    tmp = Path(tempfile.mkdtemp(prefix=".new-", dir=root))
    try:
        for path, content in files.items():
            dest = tmp.joinpath(*PurePosixPath(path).parts)
            if not dest.resolve().is_relative_to(tmp.resolve()):
                raise KitError("unsafe_path")
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(content)
        model = report.kit.get("model")
        if model and not model["file"].lower().endswith(".glb"):
            convert_model(tmp.joinpath(*PurePosixPath(model["file"]).parts), report.kit["dimensions"])
        (tmp / "meta.json").write_text(json.dumps({"level": report.level, "added": int(time.time())}), encoding="utf-8")
        if target.exists():
            raise KitError("id_taken")
        tmp.rename(target)
    finally:
        if tmp.exists():
            shutil.rmtree(tmp, ignore_errors=True)
    return read(report.kit["id"])


def _valid_id(board_id: str) -> bool:
    return bool(kitlib.ID.match(board_id))


def read(board_id: str) -> dict:
    """One stored board, as the web needs it: its kit, its pin list and its files' URLs."""
    folder = settings.BOARDS_DIR / board_id
    if not _valid_id(board_id) or not (folder / "board.json").is_file():
        raise KitError("not_found")
    meta = json.loads((folder / "meta.json").read_text(encoding="utf-8")) if (folder / "meta.json").is_file() else {}
    files = sorted(str(p.relative_to(folder).as_posix()) for p in folder.rglob("*") if p.is_file()
                   and p.name not in ("board.json", "pins.csv", "meta.json"))
    return {
        "id": board_id,
        "board": json.loads((folder / "board.json").read_text(encoding="utf-8")),
        "pinsCsv": (folder / "pins.csv").read_text(encoding="utf-8") if (folder / "pins.csv").is_file() else "",
        "files": files,
        "level": meta.get("level"),
        "added": meta.get("added"),
    }


def list_all() -> list[dict]:
    root = settings.BOARDS_DIR
    if not root.is_dir():
        return []
    out = []
    for folder in sorted(root.iterdir()):
        if folder.is_dir() and not folder.name.startswith(".") and _valid_id(folder.name):
            try:
                out.append(read(folder.name))
            except (KitError, OSError, json.JSONDecodeError):
                continue
    return out


def file_path(board_id: str, path: str) -> Path:
    """A stored file, only from inside its board's folder and only the kit's own file types."""
    folder = (settings.BOARDS_DIR / board_id).resolve()
    if not _valid_id(board_id):
        raise KitError("not_found")
    target = (folder / path).resolve()
    if not target.is_relative_to(folder) or not target.is_file() or target.name in ("meta.json",):
        raise KitError("not_found")
    if target.suffix.lower().lstrip(".") not in KIT_EXTENSIONS:
        raise KitError("not_found")
    return target


def delete(board_id: str) -> None:
    folder = settings.BOARDS_DIR / board_id
    if not _valid_id(board_id) or not folder.is_dir():
        raise KitError("not_found")
    shutil.rmtree(folder)


def editors_allow(groups_header: str | None) -> bool:
    """Who may add and remove boards (BOARDS_EDITORS): open, off, or a list of login groups."""
    rule = settings.BOARDS_EDITORS.strip()
    if rule in ("", "open"):
        return True
    if rule == "off":
        return False
    allowed = {g.strip() for g in rule.split(",") if g.strip()}
    mine = {g.strip() for g in (groups_header or "").split(",") if g.strip()}
    return bool(allowed & mine)
