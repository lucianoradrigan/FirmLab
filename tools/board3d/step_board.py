"""Any board's STEP model → a GLB in the board frame, with the callouts' anchors from its components.

For a board whose CAD names its components by reference (KiCad, Eagle and Fusion exports do:
"XDCR_BMI270:U11"), without the per-board work tools/board3d/pi5_cad.py needs for an
anonymous model:

    tools/board3d/cad.sh inspect board.step inspect.json            # step2glb.py: leaves and boxes
    tools/board3d/cad.sh convert board.step raw.glb 0.2 0.5         # step2glb.py: the GLB (m, Z up)
    python3 -I tools/board3d/step_board.py place raw.glb inspect.json placed.glb --board Board
    gltfpack -i placed.glb -o packed.glb -cc -kn -km -si 0.5          # optional: compress (see pi5.sh)
    python3 -I tools/board3d/step_board.py anchors inspect.json callouts.json anchors.json --board Board

`place` wraps the model in one node that turns the CAD frame (metres, Z up, the PCB in the XY
plane) into the board frame of docs/board-kit.md (mm, origin at the PCB's centre, its top face at
y = 0, x along the board, z down the top view): a rotation, so faces keep their winding. The PCB is
the leaf named by --board (its outline and its top face).

`anchors` reads callouts.json, `{ "<part id>": ["U11", …], … }`: each part's anchor is the top
centre of its components' boxes (bottom centre for components under the PCB), in the board frame,
in mm. Parts whose references are missing from the model are listed and left out.

`place … --callouts callouts.json --anchors anchors.json` also writes, for each callout, an empty
node `anchor:<part>` at its anchor whose extras list the component nodes it lights
(`lights: ["XDCR_BMI270:U11"]`): the explorer colours those components when the callout is
picked (glb-scene.ts, anchorLights), and its point follows the node.
"""
from __future__ import annotations

import json
import re
import struct
import sys
from pathlib import Path


def read_glb(path: str) -> tuple[dict, bytes]:
    data = Path(path).read_bytes()
    if data[:4] != b"glTF":
        raise SystemExit(f"{path}: not a GLB")
    length = struct.unpack("<I", data[12:16])[0]
    return json.loads(data[20:20 + length]), data[20 + length:]


def write_glb(path: str, gltf: dict, rest: bytes) -> None:
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * ((-len(js)) % 4)
    Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + len(rest))
                           + struct.pack("<II", len(js), 0x4E4F534A) + js + rest)


def board_box(leaves: list[dict], name: str) -> list[float]:
    for leaf in leaves:
        if leaf["name"].split(":")[0] == name or leaf["part"] == name:
            return leaf["bbox"]
    raise SystemExit(f"no leaf named {name!r} in the inspection: pass the PCB's name with --board")


def frame(box: list[float]) -> tuple[float, float, float, float, float]:
    x0, y0, _, x1, y1, top = box
    return x0, y0, x1 - x0, y1 - y0, top


def place(raw: str, inspect: str, out: str, board: str = "Board", callouts: str = "", anchors: str = "") -> None:
    leaves = json.loads(Path(inspect).read_text(encoding="utf-8"))["leaves"]
    x0, y0, w, h, top = frame(board_box(leaves, board))
    xc, yc = x0 + w / 2, y0 + h / 2
    gltf, rest = read_glb(raw)
    scene = gltf["scenes"][gltf.get("scene", 0)]
    # Column-major: X = 1000·cx − xc,  Y = 1000·cz − top,  Z = yc − 1000·cy.
    matrix = [1000, 0, 0, 0, 0, 0, -1000, 0, 0, 1000, 0, 0, -xc, -top, yc, 1]
    gltf["nodes"].append({"name": "board-frame", "matrix": matrix, "children": scene["nodes"]})
    scene["nodes"] = [len(gltf["nodes"]) - 1]
    if callouts:
        if not anchors:
            raise SystemExit("--callouts needs --anchors (the anchors.json the anchors command wrote)")
        wanted = json.loads(Path(callouts).read_text(encoding="utf-8"))
        at = json.loads(Path(anchors).read_text(encoding="utf-8"))
        names = [n.get("name", "") for n in gltf["nodes"]]
        for part, refs in wanted.items():
            if part.startswith("$") or part not in at:
                continue
            lights = [n for n in names if any(re.search(rf":{re.escape(r)}$", n) for r in refs)]
            gltf["nodes"].append({"name": f"anchor:{part}", "translation": at[part], "extras": {"lights": lights}})
            scene["nodes"].append(len(gltf["nodes"]) - 1)
            if not lights:
                print(f"anchor:{part}: no component node for {', '.join(refs)} (the point only)", file=sys.stderr)
    gltf["extras"] = {"units": "mm", "frame": "board", "width": round(w, 3), "height": round(h, 3)}
    write_glb(out, gltf, rest)
    print(f"{out}: board {w:.2f} × {h:.2f} mm, top face at {top:.3f} mm in the CAD")


def stamp(glb: str, inspect: str, board: str = "Board", copyright: str = "") -> None:
    """Put back the frame's facts after gltfpack (which drops extras), and the copyright line."""
    leaves = json.loads(Path(inspect).read_text(encoding="utf-8"))["leaves"]
    _, _, w, h, _ = frame(board_box(leaves, board))
    gltf, rest = read_glb(glb)
    gltf["extras"] = {"units": "mm", "frame": "board", "width": round(w, 3), "height": round(h, 3)}
    if copyright:
        gltf["asset"]["copyright"] = copyright
    write_glb(glb, gltf, rest)
    print(f"{glb}: {Path(glb).stat().st_size // 1024} KB")


def anchors(inspect: str, callouts: str, out: str, board: str = "Board") -> None:
    leaves = json.loads(Path(inspect).read_text(encoding="utf-8"))["leaves"]
    x0, y0, w, h, top = frame(board_box(leaves, board))
    xc, yc = x0 + w / 2, y0 + h / 2
    wanted = json.loads(Path(callouts).read_text(encoding="utf-8"))
    result, missing = {}, []
    for part, refs in wanted.items():
        if part.startswith("$"):
            continue
        boxes = [leaf["bbox"] for leaf in leaves
                 if any(re.search(rf":{re.escape(r)}(#|$)", seg) for seg in leaf["id"].split("/") for r in refs)]
        if not boxes:
            missing.append(f"{part} ({', '.join(refs)})")
            continue
        lo = [min(b[i] for b in boxes) for i in range(3)]
        hi = [max(b[i + 3] for b in boxes) for i in range(3)]
        under = hi[2] <= top + 0.01
        cx, cy = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2
        result[part] = [round(cx - xc, 1), round((lo[2] if under else hi[2]) - top, 1), round(yc - cy, 1)]
    Path(out).write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    print(f"{out}: {len(result)} anchors" + (f"; not in the model: {', '.join(missing)}" if missing else ""))


if __name__ == "__main__":
    command, *args = sys.argv[1:]
    opts = {}
    while args and args[-2:-1] and args[-2].startswith("--"):
        opts[args[-2][2:]] = args[-1]
        args = args[:-2]
    {"place": place, "anchors": anchors, "stamp": stamp}[command](*args, **opts)
