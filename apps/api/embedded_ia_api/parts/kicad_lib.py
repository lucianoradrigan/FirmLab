"""What the guided part search shows and builds, straight from KiCad's libraries:

- symbol pins and footprint geometry (for the audit against the datasheet),
- SVG previews and a GLB of a footprint's 3D model (kicad-cli),
- a symbol generated from a component pack's pin table, when KiCad has none,
- the project-local library (sym-lib-table / fp-lib-table with ${KIPRJMOD}) as a ZIP.
"""
from __future__ import annotations

import io
import math
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

from .. import settings
from . import index

TOP_SYMBOL = '\n\t(symbol "{}"\n'
PIN = re.compile(
    r'\(pin (\w+) \w+\s*\(at ([-\d.]+) ([-\d.]+)(?: ([-\d.]+))?\)\s*\(length ([-\d.]+)\)(?:\s*\(hide yes\))?'
    r'\s*\(name "((?:[^"\\]|\\.)*)"[\s\S]*?\(number "((?:[^"\\]|\\.)*)"'
)
SAFE = re.compile(r"^[A-Za-z0-9_.+\-]+$")


class PartError(ValueError):
    pass


def _check(*names: str) -> None:
    for n in names:
        if not SAFE.match(n):
            raise PartError("bad_name")


def _block(text: str, start: int) -> str:
    depth, i, in_str = 0, start, False
    while i < len(text):
        c = text[i]
        if in_str:
            if c == "\\":
                i += 1
            elif c == '"':
                in_str = False
        elif c == '"':
            in_str = True
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                return text[start : i + 1]
        i += 1
    raise PartError("unbalanced")


def symbol_block(lib: str, name: str) -> str:
    """The symbol's own S-expression; a derived symbol is flattened onto its parent's drawing."""
    _check(lib, name)
    path = settings.SYMBOLS / f"{lib}.kicad_sym"
    if not path.exists():
        raise PartError("not_found")
    text = path.read_text(encoding="utf-8")
    at = text.find(TOP_SYMBOL.format(name))
    if at < 0:
        raise PartError("not_found")
    block = _block(text, at + 2)
    parent = re.search(r'\n\t\t\(extends "([^"]+)"\)', block)
    if not parent:
        return block
    base = _block(text, text.find(TOP_SYMBOL.format(parent.group(1))) + 2)
    base = base.replace(f'(symbol "{parent.group(1)}"', f'(symbol "{name}"', 1)
    base = re.sub(rf'\(symbol "{re.escape(parent.group(1))}_(\d+_\d+)"', rf'(symbol "{name}_\1"', base)
    for key, value in re.findall(r'\(property "([^"]+)" "((?:[^"\\]|\\.)*)"', block):
        base = re.sub(rf'\(property "{re.escape(key)}" "(?:[^"\\]|\\.)*"', f'(property "{key}" "{value}"', base, count=1)
    return base


def symbol_pins(block: str) -> list[dict]:
    pins = []
    for kind, x, y, angle, length, name, number in PIN.findall(block):
        pins.append({"number": number, "name": name, "type": kind, "x": float(x), "y": float(y),
                     "angle": float(angle or 0), "length": float(length)})
    pins.sort(key=lambda p: (len(p["number"]), p["number"]))
    return pins


def symbol_details(lib: str, name: str) -> dict:
    entry = index.find_symbol(lib, name)
    if not entry:
        raise PartError("not_found")
    return {**entry, "pinList": symbol_pins(symbol_block(lib, name)),
            "footprints": index.footprints_for(entry)}


def _lib_file(symbols: list[str]) -> str:
    body = "\n".join("\t" + s.replace("\n", "\n") for s in symbols)
    return f'(kicad_symbol_lib\n\t(version 20251024)\n\t(generator "embedded-ia")\n\t(generator_version "10.0")\n{body}\n)\n'


def _svg_from(cmd: list[str], out: Path) -> str:
    subprocess.run(cmd, capture_output=True, timeout=settings.KICAD_TIMEOUT, check=False)
    svgs = sorted(out.glob("*.svg"))
    if not svgs:
        raise PartError("kicad_failed")
    return svgs[0].read_text(encoding="utf-8")


def symbol_svg_of(block: str, name: str) -> str:
    with tempfile.TemporaryDirectory() as tmp:
        lib = Path(tmp) / "preview.kicad_sym"
        lib.write_text(_lib_file([block]))
        out = Path(tmp) / "out"
        return _svg_from(["kicad-cli", "sym", "export", "svg", "-s", name, "-o", str(out), str(lib)], out)


def symbol_svg(lib: str, name: str) -> str:
    cache = settings.CACHE / "svg" / "sym" / f"{lib}__{name}.svg"
    if not cache.exists():
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(symbol_svg_of(symbol_block(lib, name), name))
    return cache.read_text()


HIDE_VALUE = re.compile(r'(\(property "Value" "(?:[^"\\]|\\.)*")')


def footprint_svg(lib: str, name: str) -> str:
    _check(lib, name)
    cache = settings.CACHE / "svg" / "fp" / f"{lib}__{name}.svg"
    if not cache.exists():
        with tempfile.TemporaryDirectory() as tmp:
            # A copy with the Value text hidden: on F.Fab it is the footprint's long name, drawn
            # larger than the part itself, and the preview is about pads, outline and courtyard.
            pretty = Path(tmp) / f"{lib}.pretty"
            pretty.mkdir()
            source = (settings.FOOTPRINTS / f"{lib}.pretty" / f"{name}.kicad_mod").read_text(encoding="utf-8")
            (pretty / f"{name}.kicad_mod").write_text(HIDE_VALUE.sub(r"\1 (hide yes)", source, count=1), encoding="utf-8")
            out = Path(tmp) / "out"
            out.mkdir()
            svg = _svg_from(["kicad-cli", "fp", "export", "svg", "--fp", name, "--sp", "-l",
                             "F.Cu,F.Paste,F.Mask,F.Silkscreen,F.Fab,F.Courtyard", "-o", str(out), str(pretty)], out)
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_text(svg)
    return cache.read_text()


def _load_footprint(lib: str, name: str):
    import pcbnew

    _check(lib, name)
    path = settings.FOOTPRINTS / f"{lib}.pretty"
    if not (path / f"{name}.kicad_mod").exists():
        raise PartError("not_found")
    return pcbnew, pcbnew.FootprintLoad(str(path), name)


def footprint_details(lib: str, name: str) -> dict:
    """Pads, pitch, body and courtyard: the numbers to compare with the datasheet's land pattern."""
    pcbnew, fp = _load_footprint(lib, name)
    mm = pcbnew.ToMM
    pads = []
    for p in fp.Pads():
        pos, size = p.GetPosition(), p.GetSize(pcbnew.F_Cu)
        layers = p.GetLayerSet()
        pads.append({
            "number": p.GetNumber(),
            "x": round(mm(pos.x), 4), "y": round(mm(pos.y), 4),
            "w": round(mm(size.x), 4), "h": round(mm(size.y), 4),
            "shape": p.ShapeType(p.GetShape(pcbnew.F_Cu)) if hasattr(p, "ShapeType") else str(p.GetShape(pcbnew.F_Cu)),
            "tht": p.GetAttribute() == pcbnew.PAD_ATTRIB_PTH,
            "paste": layers.Contains(pcbnew.F_Paste),
            "mask": layers.Contains(pcbnew.F_Mask),
        })
    numbered = [p for p in pads if p["number"]]
    pitch = None
    for a in numbered:
        for b in numbered:
            if a is not b and a["number"] != b["number"]:
                d = math.hypot(a["x"] - b["x"], a["y"] - b["y"])
                if d > 0.05 and (pitch is None or d < pitch):
                    pitch = d

    text = (settings.FOOTPRINTS / f"{lib}.pretty" / f"{name}.kicad_mod").read_text(encoding="utf-8")

    def bbox(layer: str) -> dict | None:
        # From the file's own lines and rectangles (pcbnew's boxes need a board to live on).
        xs: list[float] = []
        ys: list[float] = []
        for m in re.finditer(r"\(fp_(?:line|rect)\s*\(start ([-\d.]+) ([-\d.]+)\)\s*\(end ([-\d.]+) ([-\d.]+)\)"
                             r"[\s\S]*?\(layer \"([^\"]+)\"\)", text):
            if m.group(5) == layer:
                xs += [float(m.group(1)), float(m.group(3))]
                ys += [float(m.group(2)), float(m.group(4))]
        if not xs:
            return None
        return {"w": round(max(xs) - min(xs), 3), "h": round(max(ys) - min(ys), 3)}

    pad1 = next((p for p in pads if p["number"] == "1"), None)
    return {
        "lib": lib, "name": name,
        "description": fp.GetLibDescription(), "keywords": fp.GetKeywords(),
        "smd": all(not p["tht"] for p in pads),
        "pads": pads,
        "padCount": len({p["number"] for p in numbered}),
        "pitch": round(pitch, 3) if pitch else None,
        "pad1": pad1,
        "courtyard": bbox("F.CrtYd"),
        "fab": bbox("F.Fab"),
        "models": [m.m_Filename for m in fp.Models()],
    }


def footprint_glb(lib: str, name: str) -> bytes:
    """The footprint's 3D model as GLB: a tiny board holding only it, exported by kicad-cli."""
    cache = settings.CACHE / "glb" / f"{lib}__{name}.glb"
    if cache.exists():
        return cache.read_bytes()
    pcbnew, fp = _load_footprint(lib, name)
    if not list(fp.Models()):
        raise PartError("no_model")
    with tempfile.TemporaryDirectory() as tmp:
        board_path = Path(tmp) / "part.kicad_pcb"
        board = pcbnew.NewBoard(str(board_path))
        fp.SetPosition(pcbnew.VECTOR2I(0, 0))
        board.Add(fp)
        box = fp.GetBoundingBox(False)
        margin = pcbnew.FromMM(1.0)
        rect = pcbnew.PCB_SHAPE(board)
        rect.SetShape(pcbnew.SHAPE_T_RECT)
        rect.SetStart(pcbnew.VECTOR2I(box.GetLeft() - margin, box.GetTop() - margin))
        rect.SetEnd(pcbnew.VECTOR2I(box.GetRight() + margin, box.GetBottom() + margin))
        rect.SetLayer(pcbnew.Edge_Cuts)
        board.Add(rect)
        pcbnew.SaveBoard(str(board_path), board)
        out = Path(tmp) / "part.glb"
        subprocess.run(["kicad-cli", "pcb", "export", "glb", "--subst-models", "--include-pads", "--include-silkscreen",
                        "-f", "-o", str(out), str(board_path)], capture_output=True, timeout=settings.KICAD_TIMEOUT)
        if not out.exists():
            raise PartError("kicad_failed")
        cache.parent.mkdir(parents=True, exist_ok=True)
        cache.write_bytes(out.read_bytes())
    return cache.read_bytes()


# --------------------------------------------------------------------- generated symbols
def _q(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def generated_symbol(component: dict, footprint: str = "") -> str:
    """A KiCad symbol drawn from a component pack's pin table (left/right/bottom sides)."""
    name = component["mpn"]
    _check(name)
    sides: dict[str, list[dict]] = {"left": [], "right": [], "top": [], "bottom": []}
    for pin in component["pins"]:
        sides[pin.get("side", "left")].append(pin)
    rows = max(len(sides["left"]), len(sides["right"]), 1)
    half_w = 10.16
    top = round((rows + 1) * 2.54 / 2 / 1.27) * 1.27 + 1.27
    bottom = -top
    pins: list[str] = []

    def pin(p: dict, x: float, y: float, angle: int) -> None:
        pins.append(
            f"\t\t\t(pin {p.get('type', 'passive')} line (at {x:g} {y:g} {angle}) (length 2.54)"
            f" (name {_q(p['name'])} (effects (font (size 1.27 1.27))))"
            f" (number {_q(str(p['number']))} (effects (font (size 1.27 1.27)))))"
        )

    for i, p in enumerate(sides["left"]):
        pin(p, -half_w - 2.54, top - 2.54 * (i + 1), 0)
    for i, p in enumerate(sides["right"]):
        pin(p, half_w + 2.54, top - 2.54 * (i + 1), 180)
    for side, y, angle in (("top", top + 2.54, 270), ("bottom", bottom - 2.54, 90)):
        n = len(sides[side])
        for i, p in enumerate(sides[side]):
            pin(p, round((i - (n - 1) / 2) * 2.54, 2), y, angle)

    def prop(key: str, value: str, y: float, hide: bool) -> str:
        h = " (hide yes)" if hide else ""
        return f"\t\t(property {_q(key)} {_q(value)} (at 0 {y:g} 0){h} (effects (font (size 1.27 1.27))))"

    lines = [
        f"(symbol {_q(name)} (exclude_from_sim no) (in_bom yes) (on_board yes)",
        prop("Reference", component.get("reference", "U"), top + 3.81, False),
        prop("Value", name, bottom - 5.08, False),
        prop("Footprint", footprint, 0, True),
        prop("Datasheet", component.get("datasheet", {}).get("url", "~"), 0, True),
        prop("Description", component.get("description", ""), 0, True),
        prop("ki_keywords", " ".join(component.get("keywords", [])), 0, True),
        f"\t\t(symbol {_q(name + '_0_1')}",
        f"\t\t\t(rectangle (start {-half_w:g} {top:g}) (end {half_w:g} {bottom:g})"
        " (stroke (width 0.254) (type default)) (fill (type background)))",
        "\t\t)",
        f"\t\t(symbol {_q(name + '_1_1')}",
        *pins,
        "\t\t)",
        "\t)",
    ]
    return "\n".join(lines)


def component(component_id: str) -> dict:
    _check(component_id)
    for c in index.load_components(settings.COMPONENTS):
        if c["id"] == component_id:
            return c
    raise PartError("not_found")


# --------------------------------------------------------------------- project library ZIP
def project_library(symbol: dict, footprint: dict, nickname: str = "project") -> bytes:
    """Step 5: the files to drop into a KiCad project folder.

    symbol: {"lib", "name"} (official) or {"component": id} (generated from its pack).
    footprint: {"lib", "name"} (official), copied with its 3D model next to it.
    """
    _check(nickname, footprint["lib"], footprint["name"])
    fp_path = settings.FOOTPRINTS / f"{footprint['lib']}.pretty" / f"{footprint['name']}.kicad_mod"
    if not fp_path.exists():
        raise PartError("not_found")
    fp_ref = f"{nickname}:{footprint['name']}"
    if "component" in symbol:
        comp = component(symbol["component"])
        sym_name, block = comp["mpn"], generated_symbol(comp, fp_ref)
        origin = f"generated from packs/components/{comp['id']} ({comp.get('source', '')})"
    else:
        sym_name = symbol["name"]
        block = symbol_block(symbol["lib"], symbol["name"])
        block = re.sub(r'\(property "Footprint" "(?:[^"\\]|\\.)*"', f'(property "Footprint" {_q(fp_ref)}', block, count=1)
        origin = f"copied from KiCad's {symbol['lib']} library"

    mod = fp_path.read_text(encoding="utf-8")
    models = re.findall(r'\(model "?([^"\s)]+)"?', mod)
    files: dict[str, bytes] = {}
    for model in models:
        rel = model.replace("${KICAD10_3DMODEL_DIR}/", "").replace("${KICAD9_3DMODEL_DIR}/", "")
        src = settings.MODELS / rel
        if src.exists():
            files[f"libs/3d/{src.name}"] = src.read_bytes()
            mod = mod.replace(model, "${KIPRJMOD}/libs/3d/" + src.name)
    files[f"libs/{nickname}.pretty/{footprint['name']}.kicad_mod"] = mod.encode()
    files[f"libs/{nickname}.kicad_sym"] = _lib_file([block]).encode()
    files["sym-lib-table"] = (
        "(sym_lib_table\n\t(version 7)\n"
        f'\t(lib (name {_q(nickname)}) (type "KiCad") (uri "${{KIPRJMOD}}/libs/{nickname}.kicad_sym")'
        ' (options "") (descr "Project symbols"))\n)\n'
    ).encode()
    files["fp-lib-table"] = (
        "(fp_lib_table\n\t(version 7)\n"
        f'\t(lib (name {_q(nickname)}) (type "KiCad") (uri "${{KIPRJMOD}}/libs/{nickname}.pretty")'
        ' (options "") (descr "Project footprints"))\n)\n'
    ).encode()
    files["libs/README.txt"] = (
        f"Project library '{nickname}' made by Embedded IA's part search.\n\n"
        f"Symbol {sym_name}: {origin}.\n"
        f"Footprint {footprint['lib']}:{footprint['name']}: copied from KiCad's official library;"
        " its 3D model sits in libs/3d and is referenced through ${KIPRJMOD}.\n\n"
        "Copy sym-lib-table, fp-lib-table and libs/ into your project folder (merge the tables if your\n"
        "project already has them), reopen the project, and place the symbol from the library\n"
        f"'{nickname}'. Audit pin numbers, pad 1, pitch, courtyard and paste against the datasheet\n"
        "before release (PCB handbook, chapter 3).\n"
        "KiCad's libraries: CC-BY-SA 4.0 with an exception for designs that use them.\n"
    ).encode()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for path, data in sorted(files.items()):
            z.writestr(path, data)
    return buf.getvalue()
