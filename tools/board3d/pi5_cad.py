"""The Raspberry Pi 5 from Raspberry Pi Ltd's own CAD (MIT): the STEP's GLB → the board frame,
grouped into the callouts' components, with anchors computed from the real geometry.

    tools/board3d/cad.sh convert rpi-5b_with_graphics.step raw.glb 0.2 0.5   # step2glb.py
    python3 tools/board3d/pi5_cad.py build raw.glb grouped.glb report.json <step sha256>
    gltfpack -i grouped.glb -o packed.glb -cc -kn -ke -km -si 0.35 -se 0.0005  # meshopt
    python3 tools/board3d/pi5_cad.py stamp packed.glb report.json            # → models/board-cad.glb
    python3 tools/board3d/pi5_cad.py install report.json                     # anchors → board.json

(tools/board3d/pi5.sh runs all of it.)

The STEP (RP-010082-CA-1, "with graphics", MIT, kept out of the repository) has 3,489 solids named
OBJ<n>, so names say nothing: each solid is assigned to a component by where it sits, against the
component outlines of tools/board3d/rpi.py (read from the official mechanical drawing,
RP-008347-DS-1). Solids under 0.12 mm tall are printed graphics and stay with the board. Every
component's anchor is the top centre (bottom centre, under the PCB) of its own solids, and the
report lists how far that is from the drawing-based anchor, so a misassigned solid shows.

Frames: the GLB from step2glb.py keeps the CAD's axes in metres (Z up: OCP's writer does not turn
them). The CAD has the PCB's corner at the origin, the 40-pin header along the high-Y edge. The
board frame (docs/board-kit.md, glb.py) is mm, origin at the PCB's centre, its top face at y = 0,
x along the board, z from the header's edge towards the HDMI edge — a rotation, so faces keep
their winding:
    x = 1000·cx − W/2,   y = 1000·cz − pcb_top,   z = H/2 − 1000·cy.
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from rpi import CALLOUTS, j8_pins, pi5_parts  # noqa: E402

BOARDS = Path(__file__).resolve().parents[2] / "packs" / "boards"
FLAT = 0.12  # mm: a solid no taller than this is silkscreen or other print
PASSIVE = (0.7, 2.0)  # mm, mm²: lower and smaller than this is a resistor or capacitor nearby
MARGIN = 1.0  # mm around a drawing outline that still counts as that component
METAL = {"#9a9a9a", "#c0c0c0", "#d8d8d8", "#b4b4b4"}


def load(path: str) -> list:
    """Every solid of the GLB in world coordinates (metres): positions, normals, faces, RGBA."""
    import numpy as np
    import trimesh
    scene = trimesh.load(path, force="scene", process=False)
    out = []
    for node in scene.graph.nodes_geometry:
        matrix, name = scene.graph[node]
        mesh = scene.geometry[name]
        v = trimesh.transform_points(mesh.vertices, matrix)
        n = mesh.vertex_normals @ matrix[:3, :3].T
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
        material = getattr(mesh.visual, "material", None)
        rgba = getattr(material, "baseColorFactor", None)
        colour = tuple(int(c) for c in rgba) if rgba is not None else (180, 180, 180, 255)
        out.append((v, n, np.asarray(mesh.faces, dtype=np.uint32), colour))  # type: ignore[arg-type]
    return out


def outlines(m: dict) -> dict[str, tuple[float, float, float, float, bool]]:
    """Each component's outline on the top view (mm from the top-left corner) and its side."""
    rects = {pid: (x0, y0, x1, y1, z >= 0) for pid, _, x0, y0, x1, y1, _, z in pi5_parts(m)}
    pins = j8_pins(m)
    xs, ys = [p[0] for p in pins], [p[1] for p in pins]
    rects["header-J8"] = (min(xs) - 1.27, min(ys) - 1.27, max(xs) + 1.27, max(ys) + 1.27, True)
    return rects


def build(raw: str, out: str, report: str, source_sha: str) -> None:
    import numpy as np  # build and write_glb run in the CAD image; stamp and install need neither
    m = json.loads((BOARDS / "raspberry-pi-5" / "mechanical.json").read_text(encoding="utf-8"))
    W, H = m["outline"]["width"], m["outline"]["height"]
    solids = load(raw)
    # The PCB: the solid with the largest footprint on the CAD's XY plane. Its top face is y = 0.
    def footprint(s):
        lo, hi = s[0].min(0), s[0].max(0)
        return (hi[0] - lo[0]) * (hi[1] - lo[1])
    pcb_i = max(range(len(solids)), key=lambda i: footprint(solids[i]))
    lo, hi = solids[pcb_i][0].min(0) * 1000, solids[pcb_i][0].max(0) * 1000
    if abs(hi[0] - lo[0] - W) > 0.5 or abs(hi[1] - lo[1] - H) > 0.5:
        raise SystemExit(f"the largest solid is {hi[0] - lo[0]:.1f} × {hi[1] - lo[1]:.1f} mm, not the {W} × {H} mm PCB")
    pcb_top, pcb_bottom = hi[2], lo[2]

    def to_board(v):
        mm = v * 1000
        return np.column_stack([mm[:, 0] - W / 2, mm[:, 2] - pcb_top, H / 2 - mm[:, 1]])

    def turn(n):
        return np.column_stack([n[:, 0], n[:, 2], -n[:, 1]])
    rects = outlines(m)
    groups: dict[str, list[int]] = {k: [] for k in rects}
    groups["pcb"], groups["board"] = [pcb_i], []
    placed = []
    for i, (v, n, f, c) in enumerate(solids):
        v_mm = to_board(v)
        placed.append((v_mm, turn(n), f, c))
        if i == pcb_i:
            continue
        lo, hi = v_mm.min(0), v_mm.max(0)
        height = hi[1] - lo[1]
        area = (hi[0] - lo[0]) * (hi[2] - lo[2])
        top = hi[1] > 0.05
        bottom = lo[1] < (pcb_bottom - pcb_top) - 0.05
        # Top-view extent, mm from the corner.
        ax0, ax1 = lo[0] + W / 2, hi[0] + W / 2
        ay0, ay1 = lo[2] + H / 2, hi[2] + H / 2
        home = "board"
        if height > FLAT and not (height < PASSIVE[0] and area < PASSIVE[1]):
            for pid, (x0, y0, x1, y1, on_top) in rects.items():
                inside = x0 - MARGIN <= ax0 and ax1 <= x1 + MARGIN and y0 - MARGIN <= ay0 and ay1 <= y1 + MARGIN
                if (top if on_top else bottom) and inside:
                    home = pid
                    break
        groups[home].append(i)

    # Anchors from the components' own solids.
    found: dict[str, dict] = {}
    for pid, idx in groups.items():
        if not idx or pid in ("board", "pcb"):
            continue
        pts = np.concatenate([placed[i][0] for i in idx])
        lo, hi = pts.min(0), pts.max(0)
        on_top = rects[pid][4]
        found[pid] = {
            "solids": len(idx),
            "bbox": [round(float(x), 2) for x in (*lo, *hi)],
            "anchor": [round(float((lo[0] + hi[0]) / 2), 2), round(float(hi[1] if on_top else lo[1]), 2), round(float((lo[2] + hi[2]) / 2), 2)],
        }

    pack = json.loads((BOARDS / "raspberry-pi-5" / "board.json").read_text(encoding="utf-8"))
    drawn = {p["id"]: p["anchor"] for p in pack["parts"]}
    callouts = []
    for pid, _icon, _side, _uses, node in CALLOUTS["raspberry-pi-5"]:
        got = found.get(node)
        callouts.append({
            "part": pid,
            "node": f"part:{node}",
            "anchor": got["anchor"] if got else None,
            "drawing_anchor": drawn.get(pid),
            "delta_mm": round(float(np.linalg.norm(np.subtract(got["anchor"], drawn[pid]))), 2) if got and pid in drawn else None,
            "solids": got["solids"] if got else 0,
        })

    write_glb(out, placed, groups, callouts, W, H, source_sha)
    Path(report).write_text(json.dumps({
        "source": "RP-010082-CA-1 rpi-5b_with_graphics.step",
        "sourceSha256": source_sha,
        "pcb_top_mm_in_cad": round(float(pcb_top), 3),
        "pcb_thickness_mm": round(float(pcb_top - pcb_bottom), 3),
        "components": found,
        "callouts": callouts,
        "board_solids": len(groups["board"]),
    }, indent=1), encoding="utf-8")
    for c in callouts:
        print(f"{c['part']:14} {c['node']:20} solids={c['solids']:3} anchor={c['anchor']} Δ={c['delta_mm']} mm")


def write_glb(out: str, placed, groups, callouts, W: float, H: float, source_sha: str) -> None:
    """One node per component (`part:<id>`), one primitive per colour, anchors as empty nodes."""
    import numpy as np
    blobs: list[bytes] = []
    views, accessors, meshes, materials, nodes = [], [], [], [], []
    colour_index: dict[tuple, int] = {}
    offset = 0

    def view(data: bytes, target: int) -> int:
        nonlocal offset
        pad = (-len(data)) % 4
        blobs.append(data + b"\0" * pad)
        views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        offset += len(data) + pad
        return len(views) - 1

    def material(c: tuple) -> int:
        if c not in colour_index:
            hexc = "#%02x%02x%02x" % c[:3]
            metal = hexc in METAL
            materials.append({
                "name": hexc,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [round(x / 255, 4) for x in c[:3]] + [round(c[3] / 255, 4)],
                    "metallicFactor": 0.6 if metal else 0.0,
                    "roughnessFactor": 0.45 if metal else 0.7,
                },
                **({"alphaMode": "BLEND"} if c[3] < 255 else {}),
            })
            colour_index[c] = len(materials) - 1
        return colour_index[c]

    for gid, idx in groups.items():
        if not idx:
            continue
        by_colour: dict[tuple, list[int]] = {}
        for i in idx:
            by_colour.setdefault(placed[i][3], []).append(i)
        prims = []
        for c, members in by_colour.items():
            vs, ns, fs, base = [], [], [], 0
            for i in members:
                v, n, f, _ = placed[i]
                vs.append(v.astype(np.float32))
                ns.append(n.astype(np.float32))
                fs.append(f + base)
                base += len(v)
            v = np.concatenate(vs)
            n = np.concatenate(ns)
            f = np.concatenate(fs).astype(np.uint32).ravel()
            pv = view(v.tobytes(), 34962)
            accessors.append({"bufferView": pv, "componentType": 5126, "count": len(v), "type": "VEC3",
                              "min": [float(x) for x in v.min(0)], "max": [float(x) for x in v.max(0)]})
            pa = len(accessors) - 1
            nv = view(n.tobytes(), 34962)
            accessors.append({"bufferView": nv, "componentType": 5126, "count": len(n), "type": "VEC3"})
            na = len(accessors) - 1
            iv = view(f.tobytes(), 34963)
            accessors.append({"bufferView": iv, "componentType": 5125, "count": len(f), "type": "SCALAR"})
            prims.append({"attributes": {"POSITION": pa, "NORMAL": na}, "indices": len(accessors) - 1, "material": material(c)})
        meshes.append({"name": f"part:{gid}", "primitives": prims})
        nodes.append({"name": f"part:{gid}", "mesh": len(meshes) - 1})
    for c in callouts:
        if c["anchor"]:
            nodes.append({"name": f"anchor:{c['part']}", "translation": c["anchor"], "extras": {"lights": [c["node"]]}})
    gltf = {
        "asset": {"version": "2.0", "generator": "firmlab tools/board3d/pi5_cad.py",
                  "copyright": "3D model (c) 2026 Raspberry Pi Ltd, MIT License; converted by FirmLab contributors"},
        "extras": {"units": "mm", "width": W, "height": H, "frame": "board",
                   "source": "RP-010082-CA-1 rpi-5b_with_graphics.step", "sourceSha256": source_sha},
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": offset}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    binary = b"".join(blobs)
    total = 12 + 8 + len(js) + 8 + len(binary)
    with open(out, "wb") as fh:
        fh.write(struct.pack("<III", 0x46546C67, 2, total))
        fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
        fh.write(struct.pack("<II", len(binary), 0x004E4942) + binary)


COPYRIGHT = "3D model (c) 2026 Raspberry Pi Ltd, MIT License (see LICENSE-board-cad.txt); converted by FirmLab contributors"


def stamp(packed: str, report: str) -> None:
    """Put back what gltfpack drops: the copyright and the frame's facts. Writes the pack's model."""
    data = Path(packed).read_bytes()
    length = struct.unpack("<I", data[12:16])[0]
    gltf = json.loads(data[20:20 + length])
    rest = data[20 + length:]
    facts = json.loads(Path(report).read_text(encoding="utf-8"))
    m = json.loads((BOARDS / "raspberry-pi-5" / "mechanical.json").read_text(encoding="utf-8"))
    gltf["asset"]["copyright"] = COPYRIGHT
    gltf["extras"] = {"units": "mm", "width": m["outline"]["width"], "height": m["outline"]["height"],
                      "frame": "board", "source": facts["source"], "sourceSha256": facts["sourceSha256"]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    out = BOARDS / "raspberry-pi-5" / "models" / "board-cad.glb"
    out.write_bytes(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + len(rest))
                    + struct.pack("<II", len(js), 0x4E4F534A) + js + rest)
    print(f"{out.relative_to(BOARDS.parents[1])}: {out.stat().st_size // 1024} KB")


def install(report: str) -> None:
    """The callouts point where the CAD's components are; the drawn model stays as the fallback."""
    facts = json.loads(Path(report).read_text(encoding="utf-8"))
    path = BOARDS / "raspberry-pi-5" / "board.json"
    pack = json.loads(path.read_text(encoding="utf-8"))
    anchors = {c["part"]: c["anchor"] for c in facts["callouts"] if c["anchor"]}
    missing = [p["id"] for p in pack["parts"] if p["id"] not in anchors]
    if missing:
        raise SystemExit(f"no CAD anchor for {', '.join(missing)}: not installed")
    for p in pack["parts"]:
        p["anchor"] = anchors[p["id"]]
    pack["model3d"] = {"src": "models/board-cad.glb", "frame": "board", "fallback": "models/board.glb"}
    path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{path.relative_to(BOARDS.parents[1])}: {len(anchors)} anchors from the CAD")


if __name__ == "__main__":
    command, *rest = sys.argv[1:]
    {"build": build, "stamp": stamp, "install": install}[command](*rest)
