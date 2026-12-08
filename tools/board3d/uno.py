"""The Arduino Uno R3's own top view (SVG) and 3D model (GLB), drawn from its mechanical data.

    python3 tools/board3d/uno.py          # writes images/top.svg, models/board.glb and the anchors

Sources: the board's outline (2.700 × 2.100 in = 68.58 × 53.34 mm), mounting holes and the shield
header grid are the published Arduino Uno Rev3 drawing (docs.arduino.cc/hardware/uno-rev3); the
header positions are read from packs/boards/arduino-uno-r3/board.json and pins.csv, so the model,
the picture and the pin list cannot disagree. Component bodies (USB-B, DC jack, chips, LEDs,
reset button) are placed and sized from the same drawing and photos, within about a millimetre:
good for callouts, not for a mechanical fit. Our own work: CC BY 4.0, like the kit.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

from glb import Board, box

KIT = Path(__file__).resolve().parents[2] / "packs" / "boards" / "arduino-uno-r3"
MIL = 0.0254
W, H = 68.58, 53.34
HOLES = [(550, 100), (600, 2000), (2600, 300), (2600, 1400)]  # mil, from the bottom-left corner
HOLE_D = 3.2


def from_bottom(xmil: float, ymil: float) -> tuple[float, float]:
    return xmil * MIL, H - ymil * MIL


def header_pins(kit: dict, pins: list[dict]) -> dict[str, list[tuple[float, float]]]:
    """Each header's pin centres in mm from the top-left corner, in pin order. Single rows run in
    +x (top and bottom headers); a two-row header has pin 1 at (row 1, col 1), rows across x."""
    out = {}
    for h in kit["headers"]:
        mine = sorted((p for p in pins if p["header"] == h["id"]), key=lambda p: int(p["position"]))
        x0, y0, pitch = h["position"]["x"], h["position"]["y"], h["pitch_mm"]
        if h["rows"] == 1:
            out[h["id"]] = [(x0 + i * pitch, y0) for i in range(len(mine))]
        else:
            out[h["id"]] = [(x0 + (int(p["row"]) - 1) * pitch, y0 + (int(p["col"]) - 1) * pitch) for p in mine]
    return out


# Component bodies: (id, colour, x0, y0, x1, y1, height) in mm from the top-left corner.
PARTS = [
    ("usb", "#c0c0c0", -6.35, 9.4, 9.9, 21.4, 10.9),
    ("dc-jack", "#1b1b1b", -1.8, 40.4, 12.2, 49.4, 10.9),
    ("atmega328p", "#2a2a2a", 29.6, 33.9, 65.2, 41.5, 3.6),
    ("atmega16u2", "#2a2a2a", 19.2, 10.8, 24.2, 15.8, 0.9),
    ("crystal", "#c0c0c0", 33.0, 24.0, 36.0, 32.0, 3.5),
    ("regulator", "#2a2a2a", 3.0, 33.0, 9.6, 39.0, 2.3),
    ("reset", "#c0c0c0", 3.2, 2.0, 9.2, 8.0, 3.2),
    ("led-l", "#e8c547", 26.2, 7.6, 27.8, 8.4, 0.6),
    ("led-tx", "#e8c547", 26.2, 11.0, 27.8, 11.8, 0.6),
    ("led-rx", "#e8c547", 26.2, 12.8, 27.8, 13.6, 0.6),
    ("led-on", "#5fbf52", 58.3, 19.0, 59.9, 19.8, 0.6),
]
SOCKET = ("socket", "#3a3a3a", 28.8, 33.2, 66.0, 42.2, 2.8)

# Callouts: part id (as the platform names it) → the component node it points at.
CALLOUTS = {
    "usb-b": "usb",
    "dc-jack": "dc-jack",
    "atmega328p": "atmega328p",
    "atmega16u2": "atmega16u2",
    "led-l": "led-l",
    "reset-button": "reset",
    "shield-headers": None,  # the DIGITAL0 header's middle
    "power-header": None,  # the POWER header's middle
    "icsp": None,
}


# The components a callout lights when it points at a header rather than one part.
LIGHTS = {
    "shield-headers": ["header-DIGITAL0", "header-DIGITAL8"],
    "power-header": ["header-POWER", "header-ANALOG"],
    "icsp": ["header-ICSP"],
    "usb-b": ["usb"],
    "reset-button": ["reset"],
}


def build() -> tuple[bytes, str, list[dict]]:
    kit = json.loads((KIT / "board.json").read_text(encoding="utf-8"))
    pins = list(csv.DictReader((KIT / "pins.csv").read_text(encoding="utf-8").splitlines()))
    grid = header_pins(kit, pins)
    b = Board(W, H)
    b.add("part:pcb", box(W, 1.6, H), "#0f7f8c", W / 2, H / 2, -1.6)
    for n, (x, y) in enumerate(HOLES, 1):
        b.hole(n, *from_bottom(x, y), HOLE_D)
    for pid, colour, x0, y0, x1, y1, h in [SOCKET, *PARTS]:
        b.part(pid, colour, x0, y0, x1, y1, h, 2.8 if pid == "atmega328p" else 0.0)
    for hid, centres in grid.items():
        b.header(hid, centres, female=hid != "ICSP")
    anchors = []
    tops = {pid: ((x0 + x1) / 2, (y0 + y1) / 2, h + (2.8 if pid == "atmega328p" else 0)) for pid, _, x0, y0, x1, y1, h in PARTS}
    mid = lambda hid: (sum(p[0] for p in grid[hid]) / len(grid[hid]), grid[hid][0][1], 8.5)  # noqa: E731
    tops["shield-headers"], tops["power-header"] = mid("DIGITAL0"), mid("POWER")
    tops["icsp"] = (sum(p[0] for p in grid["ICSP"]) / 6, sum(p[1] for p in grid["ICSP"]) / 6, 8.5)
    for part, node in CALLOUTS.items():
        x, y, z = tops[node or part]
        b.marker(f"anchor:{part}", x, y, z, [f"part:{n}" for n in LIGHTS.get(part, [node or part])])
        anchors.append({"part": part, "label": part, "at": b.at(x, y, z)})
    return b.glb(), svg(grid), anchors


def svg(grid: dict[str, list[tuple[float, float]]]) -> str:
    """The top view, 10 px per mm, with the same parts."""
    s = 10
    out = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-80 -10 {int(W * s) + 100} {int(H * s) + 20}" width="1460" height="1100">',
        "<title>Arduino Uno R3, top view (drawn from its mechanical data)</title>",
        f'<rect x="0" y="0" width="{W * s:.1f}" height="{H * s:.1f}" rx="25" fill="#0f7f8c"/>',
    ]
    for x, y in (from_bottom(*h) for h in HOLES):
        out.append(f'<circle cx="{x * s:.1f}" cy="{y * s:.1f}" r="{HOLE_D / 2 * s:.1f}" fill="#f4f4f4" stroke="#c9a64a" stroke-width="6"/>')
    for pid, colour, x0, y0, x1, y1, _ in [SOCKET, *PARTS]:
        out.append(f'<rect x="{x0 * s:.1f}" y="{y0 * s:.1f}" width="{(x1 - x0) * s:.1f}" height="{(y1 - y0) * s:.1f}" fill="{colour}" rx="4"><title>{pid}</title></rect>')
    for hid, centres in grid.items():
        xs, ys = [p[0] for p in centres], [p[1] for p in centres]
        out.append(f'<rect x="{(min(xs) - 1.27) * s:.1f}" y="{(min(ys) - 1.27) * s:.1f}" width="{(max(xs) - min(xs) + 2.54) * s:.1f}" height="{(max(ys) - min(ys) + 2.54) * s:.1f}" fill="#1b1b1b"><title>{hid}</title></rect>')
        for i, (x, y) in enumerate(centres):
            fill = "#c9a64a" if i == 0 else "#555"
            out.append(f'<rect x="{(x - 0.5) * s:.1f}" y="{(y - 0.5) * s:.1f}" width="10" height="10" fill="{fill}"/>')
    out.append("</svg>")
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    glb, picture, anchors = build()
    (KIT / "models" / "board.glb").write_bytes(glb)
    (KIT / "images" / "top.svg").write_text(picture, encoding="utf-8")
    kit_path = KIT / "board.json"
    kit = json.loads(kit_path.read_text(encoding="utf-8"))
    kit["anchors"] = anchors
    # Drawn in the anchors' frame: the viewer only scales it (glb-scene.ts).
    kit["model"] = {**kit["model"], "frame": "board"}
    kit_path.write_text(json.dumps(kit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"board.glb {len(glb) // 1024} KB, top.svg, {len(anchors)} anchors")
