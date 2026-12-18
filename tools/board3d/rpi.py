"""The Raspberry Pi 5 3D model (GLB), built from its official mechanical drawing.

    python3 tools/board3d/rpi.py      # writes packs/boards/raspberry-pi-5/models/board.glb and the anchors

Etapa 25: the Zero 2 W's model is no longer built here. Its own, fuller model is made in the 3D
workshop (firmlab-modelos, scripts/zero2w.py, MIT) and its anchors are read from that model
(anchors_from_glb.py). ZERO and its callouts stay below as the record of the first model; the
main block skips the Zero so it cannot overwrite the new one.

Raspberry Pi publishes no redistributable 3D model of either board, so these are our own (MIT, like
the rest of the course), built from the facts in packs/boards/<id>/mechanical.json (read from the
official drawings: outline, mounting holes, the 40-pin header, the dimensioned connectors). Those
are exact to the drawing; the other component bodies (chips, the FPC connectors, LEDs, the
microSD slot) are placed from the drawing's outlines and photos within about 1–2 mm: good for
callouts, not for a mechanical fit. packages/pack-schema/src/models.test.ts checks the GLB against
mechanical.json (±0.3 mm).
"""
from __future__ import annotations

import json
from pathlib import Path

from glb import Board, box, cylinder

BOARDS = Path(__file__).resolve().parents[2] / "packs" / "boards"
PCB = 1.6
GREEN = "#1f7a3e"


def j8_pins(m: dict) -> list[tuple[float, float]]:
    """Pins 1…40 of J8 in order: odd pins on the inner row (pin 1's), even ones on the edge row."""
    h = m["header"]
    (x1, y_odd), (_, y_even) = h["pin1"], h["evenRow"]
    return [(x1 + ((n - 1) // 2) * h["pitch"], y_odd if n % 2 else y_even) for n in range(1, h["pins"] + 1)]


# Component bodies: (id, colour, x0, y0, x1, y1, height, base z). Base z < 0: under the PCB.
PI5 = [
    ("bcm2712", "#b8bcc0", 24.6, 24.6, 41.6, 42.4, 2.0, 0.0),
    ("ram", "#222222", 51.5, 15.0, 64.7, 27.6, 1.0, 0.0),
    ("wireless", "#c0c0c0", 6.9, 7.4, 17.5, 20.0, 1.6, 0.0),
    ("pcie", "#e9e2cc", 0.4, 21.8, 3.6, 33.4, 2.4, 0.0),
    ("cam0", "#e9e2cc", 47.2, 40.2, 49.8, 53.6, 2.4, 0.0),
    ("cam1", "#e9e2cc", 53.5, 40.2, 56.1, 53.6, 2.4, 0.0),
    ("fan", "#f0f0f0", 65.7, 1.0, 68.3, 6.9, 3.2, 0.0),
    ("poe", "#1b1b1b", 58.9, 43.4, 62.4, 47.2, 2.5, 0.0),
    ("uart", "#f0f0f0", 30.6, 48.6, 33.6, 52.0, 3.0, 0.0),
    # J5 (RTC battery), between USB-C and HDMI0, and the side power button on the left edge:
    # positions from Raspberry Pi Ltd's own CAD (RP-010082-CA-1, MIT), see pi5_cad.py.
    ("battery", "#deb87a", 17.0, 49.8, 21.0, 52.7, 4.25, 0.0),
    ("leds", "#d64545", 0.6, 41.9, 2.2, 43.5, 0.6, 0.0),
    ("power-button", "#1b1b1b", -0.5, 35.4, 3.0, 39.9, 3.3, 0.0),
    ("microsd", "#c0c0c0", -2.4, 22.0, 12.0, 34.0, 1.4, -PCB - 1.4),
]
ZERO = [
    ("rp3a0", "#2a2a2a", 19.8, 7.4, 34.5, 22.1, 1.2, 0.0),
    ("wireless", "#c0c0c0", 38.1, 9.4, 49.2, 20.8, 1.4, 0.0),
    ("microsd", "#c0c0c0", -1.6, 6.3, 13.0, 17.8, 1.4, 0.0),
    ("csi", "#e9e2cc", 61.2, 6.9, 65.0, 20.8, 1.2, 0.0),
    ("led", "#5fbf52", 52.2, 19.0, 53.8, 20.2, 0.6, 0.0),
]


def edge_connector(m: dict, name: str, width: float, depth: float, height: float, colour: str) -> tuple:
    """A connector the drawing dimensions: centred on its x (bottom edge) or y (right edge)."""
    c = m["connectors"][name]
    w, h = m["outline"]["width"], m["outline"]["height"]
    if c["edge"] == "bottom":
        return (name, colour, c["x"] - width / 2, h - depth + 1.0, c["x"] + width / 2, h + 1.0, height, 0.0)
    out = w + c.get("overhang", 0)
    return (name, colour, out - depth, c["y"] - width / 2, out, c["y"] + width / 2, height, 0.0)


def pi5_parts(m: dict) -> list[tuple]:
    return PI5 + [
        edge_connector(m, "usb-c", 9.0, 7.4, 3.2, "#c0c0c0"),
        edge_connector(m, "hdmi0", 6.6, 7.6, 3.0, "#c0c0c0"),
        edge_connector(m, "hdmi1", 6.6, 7.6, 3.0, "#c0c0c0"),
        edge_connector(m, "ethernet", 16.0, 21.3, 13.5, "#c0c0c0"),
        edge_connector(m, "usb-a-lower", 13.2, 17.3, 16.0, "#c0c0c0"),
        edge_connector(m, "usb-a-upper", 13.2, 17.3, 16.0, "#c0c0c0"),
    ]


def zero_parts(m: dict) -> list[tuple]:
    return ZERO + [
        edge_connector(m, "mini-hdmi", 11.2, 7.6, 3.2, "#c0c0c0"),
        edge_connector(m, "usb-data", 7.6, 5.6, 2.8, "#c0c0c0"),
        edge_connector(m, "usb-power", 7.6, 5.6, 2.8, "#c0c0c0"),
    ]


# The callouts of each board: part id (key in the "home" catalogue, board.parts.<id>) → its icon,
# label side, which lessons use it, and the component it points at.
CALLOUTS = {
    "raspberry-pi-5": [
        ("bcm2712", "module", "left", {"tracks": ["rpi"]}, "bcm2712"),
        ("gpio40", "header", "right", {"tracks": ["rpi"]}, "header-J8"),
        ("pi5-power", "usbc", "left", {"usb": True}, "usb-c"),
        ("pi5-ram", "memory", "left", {}, "ram"),
        ("pi5-usb", "usbc", "right", {}, "usb-a-lower"),
        ("pi5-ethernet", "cable", "right", {}, "ethernet"),
        ("pi5-hdmi", "cable", "left", {}, "hdmi0"),
        ("pi5-pcie", "cable", "left", {}, "pcie"),
        ("pi5-mipi", "cable", "right", {}, "cam0"),
        ("pi5-fan", "header", "right", {}, "fan"),
        ("pi5-rtc", "header", "left", {}, "battery"),
        ("pi5-uart", "header", "left", {}, "uart"),
        ("pi5-button", "button", "left", {}, "power-button"),
        ("pi5-leds", "led", "left", {}, "leds"),
        ("pi5-wireless", "antenna", "left", {}, "wireless"),
        ("pi5-microsd", "memory", "left", {}, "microsd"),
    ],
    "raspberry-pi-zero-2w": [
        ("rp3a0", "module", "left", {"tracks": ["rpi"]}, "rp3a0"),
        ("gpio40", "header", "right", {"tracks": ["rpi"]}, "header-J8"),
        ("zero-power", "usbc", "left", {"usb": True}, "usb-power"),
        ("zero-usb", "usbc", "right", {}, "usb-data"),
        ("zero-hdmi", "cable", "left", {}, "mini-hdmi"),
        ("zero-csi", "cable", "right", {}, "csi"),
        ("zero-microsd", "memory", "left", {}, "microsd"),
        ("zero-wireless", "antenna", "right", {}, "wireless"),
        ("zero-led", "led", "right", {}, "led"),
    ],
}


def build(board_id: str) -> tuple[bytes, list[dict]]:
    m = json.loads((BOARDS / board_id / "mechanical.json").read_text(encoding="utf-8"))
    w, h = m["outline"]["width"], m["outline"]["height"]
    b = Board(w, h)
    b.add("part:pcb", box(w, PCB, h), GREEN, w / 2, h / 2, -PCB)
    for n, (x, y) in enumerate(m["holes"]["centres"], 1):
        b.hole(n, x, y, m["holes"]["diameter"])
    parts = pi5_parts(m) if board_id == "raspberry-pi-5" else zero_parts(m)
    for pid, colour, x0, y0, x1, y1, height, z in parts:
        b.part(pid, colour, x0, y0, x1, y1, height, z)
    pins = j8_pins(m)
    populated = m["header"].get("populated", True)
    if populated:
        b.header("J8", pins, female=False)
    else:
        # The bare footprint: plated holes, pin 1 square, as on the board.
        for i, (x, y) in enumerate(pins):
            mesh = box(1.6, 0.05, 1.6) if i == 0 else cylinder(0.8, 0.05, 12)
            b.add(f"pad:J8:{i + 1}", mesh, "#c9a64a", x, y, 0.0)
        b.marker("pin1:J8", pins[0][0], pins[0][1], 0.0)
    # Where each callout lands: the top centre of its component.
    tops = {pid: ((x0 + x1) / 2, (y0 + y1) / 2, z + height if z >= 0 else z) for pid, _, x0, y0, x1, y1, height, z in parts}
    xs, ys = [p[0] for p in pins], [p[1] for p in pins]
    tops["header-J8"] = ((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, 8.5 if populated else 0.2)
    anchors = []
    for pid, icon, side, uses, node in CALLOUTS[board_id]:
        x, y, z = tops[node]
        # A bare header footprint has no body: the callout lights its 40 pads.
        lights = [f"pad:J8:{n}" for n in range(1, len(pins) + 1)] if node == "header-J8" and not populated else [f"part:{node}"]
        b.marker(f"anchor:{pid}", x, y, z, lights)
        anchors.append({"id": pid, "icon": icon, "side": side, "uses": uses, "anchor": b.at(x, y, z)})
    return b.glb(), anchors


# Boards whose model this script writes (Etapa 25: not the Zero 2 W, made in the 3D workshop).
WRITES = ("raspberry-pi-5",)

if __name__ == "__main__":
    for board_id in WRITES:
        glb, parts = build(board_id)
        folder = BOARDS / board_id
        (folder / "models" / "board.glb").write_bytes(glb)
        pack_path = folder / "board.json"
        pack = json.loads(pack_path.read_text(encoding="utf-8"))
        if (folder / "models" / "board-cad.glb").exists():
            # The manufacturer's CAD model is shown, this one is its fallback: the callouts keep the
            # anchors pi5_cad.py measured on the CAD (this model carries its own, close to them).
            cad = {p["id"]: p["anchor"] for p in pack["parts"]}
            parts = [{**p, "anchor": cad.get(p["id"], p["anchor"])} for p in parts]
        else:
            # Drawn in the anchors' frame: the viewer only scales it (glb-scene.ts).
            pack["model3d"] = {"src": "models/board.glb", "frame": "board"}
        pack["parts"] = parts
        pack_path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"{board_id}: board.glb {len(glb) // 1024} KB, {len(parts)} callouts")
