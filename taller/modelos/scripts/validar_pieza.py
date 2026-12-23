"""FirmLab Etapa 28A: checks a part's GLB against the contract with the 28B (python3 -I).

  validar_pieza.py <part.glb> <piezas/<id>.json> [--variante <v>] [--firmlab <path to FirmLab, this repository by default>]

A part that fails is not delivered. Checks (§2 and §28A.5 of the stage document):
  - units and axes: metres (a plausible size), the root node not turned or scaled;
  - origin: the body's meshes (the sheet's "cuerpo") centred in x and z, their base at y = 0;
  - pin:* : the same names as the netlist (module.json signals, plus the pins the netlist adds and
    the part's extra physical legs, both listed in the sheet), every one present; the legs on the
    2.54 mm grid relative to the first pin; the tips of breadboard parts below y = 0;
  - emit:* : a mesh whose material has emissive 0;  anim:* : an axis and a range in extras;
  - screen:* : a mesh with UVs from 0 to 1;
  - the breadboard's grid in the root's extras: every hole on the pitch, every hole in exactly one
    connection group, the right number of points;
  - budgets: triangles, file size, texture size; the licence and copyright.
Writes <part>.validacion.json next to the GLB.
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from glb import Glb  # noqa: E402

import numpy as np  # noqa: E402

PITCH = 0.00254
TOL = 0.00003  # 0.03 mm


def args():
    a = sys.argv[1:]
    out = {"glb": a[0], "sheet": a[1], "variant": None, "firmlab": str(Path(__file__).resolve().parents[3])}
    if "--variante" in a:
        out["variant"] = a[a.index("--variante") + 1]
    if "--firmlab" in a:
        out["firmlab"] = a[a.index("--firmlab") + 1]
    return out


def image_size(glb: Glb, img: dict) -> tuple[int, int]:
    view = glb.gltf["bufferViews"][img["bufferView"]]
    start = view.get("byteOffset", 0)
    data = glb.binary[start : start + view["byteLength"]]
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:2] == b"\xff\xd8":  # JPEG: walk to the SOF marker
        i = 2
        while i < len(data):
            marker, size = data[i + 1], struct.unpack(">H", data[i + 2 : i + 4])[0]
            if marker in (0xC0, 0xC1, 0xC2):
                h, w = struct.unpack(">HH", data[i + 5 : i + 9])
                return w, h
            i += 2 + size
    return (0, 0)


def mesh_bbox(glb: Glb, i: int):
    node = glb.nodes()[i]
    m = glb.world[i]
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    for prim in glb.gltf["meshes"][node["mesh"]]["primitives"]:
        p = glb.accessor(prim["attributes"]["POSITION"])
        w = p @ m[:3, :3].T + m[:3, 3]
        lo, hi = np.minimum(lo, w.min(axis=0)), np.maximum(hi, w.max(axis=0))
    return lo, hi


def main() -> int:
    a = args()
    glb = Glb.read(a["glb"])
    sheet = json.loads(Path(a["sheet"]).read_text())
    budget = {"triangulos": 5000, "kb": 300, "textura_px": 512, **sheet.get("presupuesto", {})}
    errors: list[str] = []
    notes: list[str] = []
    nodes = glb.nodes()
    by_name = {n.get("name"): i for i, n in enumerate(nodes) if n.get("name")}

    # ---- root, units, axes ----------------------------------------------------------------------
    roots = glb.gltf["scenes"][glb.gltf.get("scene", 0)]["nodes"]
    part_id = sheet.get("id_variante", sheet["id"]) if a["variant"] else sheet["id"]
    if len(roots) != 1 or nodes[roots[0]].get("name") != part_id:
        errors.append(f"la escena debe tener un solo nodo raíz llamado {part_id!r}")
    root = nodes[roots[0]]
    if any(k in root for k in ("rotation", "scale", "matrix")):
        errors.append("el nodo raíz no debe tener giro ni escala (Y arriba, metros)")
    lo, hi = glb.bbox()
    size = np.array(hi) - np.array(lo)
    if not (0.002 < size.max() < 0.5):
        errors.append(f"tamaño {size.max():.4f}: no parece estar en metros")
    extras = root.get("extras") or {}
    if extras.get("licencia") != "MIT":
        errors.append("el nodo raíz no dice licencia MIT")
    if "MIT" not in (glb.gltf.get("asset", {}).get("copyright") or ""):
        errors.append("asset.copyright no dice MIT")

    # ---- origin ---------------------------------------------------------------------------------
    body = [by_name[n] for n in sheet.get("cuerpo", []) if n in by_name]
    if len(body) != len(sheet.get("cuerpo", [])):
        errors.append(f"faltan mallas del cuerpo: {sorted(set(sheet.get('cuerpo', [])) - set(by_name))}")
    if body:
        blo, bhi = np.full(3, np.inf), np.full(3, -np.inf)
        for i in body:
            l, h = mesh_bbox(glb, i)
            blo, bhi = np.minimum(blo, l), np.maximum(bhi, h)
        cx, cz = (blo[0] + bhi[0]) / 2, (blo[2] + bhi[2]) / 2
        tol = max(0.0005, 0.02 * max(bhi[0] - blo[0], bhi[2] - blo[2]))
        if abs(cx) > tol or abs(cz) > tol:
            errors.append(f"el cuerpo no está centrado en x/z: ({cx * 1000:.2f}, {cz * 1000:.2f}) mm")
        base = sheet.get("base_y_cuerpo", 0.0) / 1000
        if abs(blo[1] - base) > 0.0003:
            errors.append(f"la base del cuerpo está en y = {blo[1] * 1000:.2f} mm (se espera {base * 1000:.2f})")
    else:
        errors.append("la ficha no nombra las mallas del cuerpo ('cuerpo')")

    # ---- pins -----------------------------------------------------------------------------------
    pins = {n[4:]: i for n, i in by_name.items() if n.startswith("pin:")}
    required: set[str] = set(sheet.get("netlist", []))
    if sheet.get("modulo"):
        mod_path = Path(a["firmlab"]) / "packs" / "components" / sheet["modulo"] / "module.json"
        mod = json.loads(mod_path.read_text())
        required |= {s["name"] for s in mod["signals"]}
    allowed = required | set(sheet.get("fisicos", []))
    if required - set(pins):
        errors.append(f"faltan pines del netlist: {sorted(required - set(pins))}")
    if set(pins) - allowed:
        errors.append(f"pines que el netlist no conoce: {sorted(set(pins) - allowed)}")
    declared = {p["nombre"] for p in sheet.get("pines", [])}
    if declared != set(pins):
        errors.append(f"los pines del GLB no son los de la ficha: {sorted(declared ^ set(pins))}")
    pos = {name: np.array(glb.position(i)) for name, i in pins.items()}
    order = [p["nombre"] for p in sheet.get("pines", []) if p["nombre"] in pos]
    if order and sheet.get("paso", True):
        first = pos[order[0]]
        for name in order[1:]:
            d = pos[name] - first
            for axis, v in (("x", d[0]), ("z", d[2])):
                k = round(v / PITCH)
                if abs(v - k * PITCH) > TOL:
                    errors.append(f"pin:{name} fuera de la rejilla de 2,54 mm en {axis} ({v * 1000:.3f} mm)")
    if sheet.get("protoboard"):
        for name, p in pos.items():
            if not (-0.009 < p[1] < 0):
                errors.append(f"pin:{name}: la punta debe quedar dentro de la protoboard (y = {p[1] * 1000:.2f} mm)")

    # ---- emit, anim, screen ---------------------------------------------------------------------
    for name, i in by_name.items():
        node = nodes[i]
        if name.startswith("emit:"):
            if "mesh" not in node:
                errors.append(f"{name} no es una malla")
                continue
            for prim in glb.gltf["meshes"][node["mesh"]]["primitives"]:
                mat = glb.gltf["materials"][prim["material"]]
                if any(v > 0 for v in mat.get("emissiveFactor", [0, 0, 0])):
                    errors.append(f"{name}: emissive debe ser 0 por defecto")
            if not (node.get("extras") or {}).get("color"):
                notes.append(f"{name}: sin color de brillo en extras")
        elif name.startswith("anim:"):
            x = node.get("extras") or {}
            if x.get("eje") not in ("x", "y", "z") or not isinstance(x.get("min"), (int, float)) or not isinstance(x.get("max"), (int, float)) or x["min"] >= x["max"] or x.get("unidad") not in ("grados", "m"):
                errors.append(f"{name}: extras debe traer eje (x/y/z), min < max y unidad (grados o m): {x}")
        elif name.startswith("screen:"):
            if "mesh" not in node:
                errors.append(f"{name} no es una malla")
                continue
            prim = glb.gltf["meshes"][node["mesh"]]["primitives"][0]
            if "TEXCOORD_0" not in prim["attributes"]:
                errors.append(f"{name}: sin UV")
            else:
                uv = glb.accessor(prim["attributes"]["TEXCOORD_0"])
                if uv.min() < -1e-4 or uv.max() > 1 + 1e-4 or uv.min() > 1e-3 or uv.max() < 1 - 1e-3:
                    errors.append(f"{name}: las UV deben ir de 0 a 1 ({uv.min():.3f}…{uv.max():.3f})")
    for want in sheet.get("nodos_requeridos", []):
        if want not in by_name:
            errors.append(f"falta el nodo {want}")

    # ---- the breadboard grid --------------------------------------------------------------------
    if extras.get("tipo") == "protoboard":
        holes = extras.get("agujeros", {})
        if len(holes) != extras.get("puntos") or (sheet.get("puntos") and len(holes) != sheet["puntos"]):
            errors.append(f"la protoboard tiene {len(holes)} agujeros (se esperan {sheet.get('puntos')})")
        x0 = extras["a1"][0]
        for name, (x, z) in holes.items():
            k = round((x - x0) / PITCH)
            if abs(x - x0 - k * PITCH) > TOL:
                errors.append(f"agujero {name} fuera del paso en x")
                break
        seen: dict[str, int] = {}
        for g in extras.get("conexiones", []):
            for h in g["agujeros"]:
                seen[h] = seen.get(h, 0) + 1
        if set(seen) != set(holes) or any(v != 1 for v in seen.values()):
            errors.append("cada agujero debe estar en exactamente un grupo de 'conexiones'")
        top = extras["a1"][1]
        if abs(hi[1] - top) > 0.0002:
            errors.append(f"la cara superior está en {hi[1] * 1000:.2f} mm y a1 dice {top * 1000:.2f}")

    # ---- budgets --------------------------------------------------------------------------------
    tris = glb.triangles()
    kb = Path(a["glb"]).stat().st_size / 1024
    if tris > budget["triangulos"]:
        errors.append(f"{tris} triángulos > {budget['triangulos']}")
    if kb > budget["kb"]:
        errors.append(f"{kb:.0f} KB > {budget['kb']} KB")
    textures = [image_size(glb, img) for img in glb.gltf.get("images", [])]
    for w, h in textures:
        if max(w, h) > budget["textura_px"]:
            errors.append(f"textura de {w}×{h} > {budget['textura_px']} px")

    report = {
        "pieza": part_id,
        "ok": not errors,
        "errores": errors,
        "notas": notes,
        "triangulos": tris,
        "kb": round(kb, 1),
        "texturas": [f"{w}x{h}" for w, h in textures],
        "tamano_mm": [round(float(v) * 1000, 2) for v in size],
        "pin": sorted(pins),
        "emit": sorted(n for n in by_name if n.startswith("emit:")),
        "anim": sorted(n for n in by_name if n.startswith("anim:")),
        "screen": sorted(n for n in by_name if n.startswith("screen:")),
    }
    Path(a["glb"]).with_suffix(".validacion.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    status = "OK" if not errors else "FALLA"
    print(f"VALIDACION {part_id}: {status} · {tris} triángulos · {kb:.0f} KB · texturas {report['texturas']} · tamaño {report['tamano_mm']} mm")
    for e in errors:
        print(f"  ✗ {e}")
    for n in notes:
        print(f"  · {n}")
    return 0 if not errors else 1


if __name__ == "__main__":
    sys.exit(main())
