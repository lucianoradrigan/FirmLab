#!/usr/bin/env python3
"""Generates the reference KiCad projects of the PCB course (KiCad 10, run inside kicad/kicad).

    make kicad-ref      (docker run kicad/kicad:10.0.8-full python3 generate.py)

devkitc-shield/            a 2-layer carrier for the ESP32-S3-DevKitC-1: LED + resistor (GPIO5),
                           push button with pull-up (GPIO4), Qwiic/STEMMA QT I2C connector with
                           pull-ups (GPIO8 SDA, GPIO9 SCL) and decoupling. ERC and DRC clean.
devkitc-shield-drc-error/  the same board with one known defect: part of the SCL track runs
                           0.1 mm from SDA, below the 0.2 mm clearance. Its DRC must report it.

The schematic is written as S-expressions, with the symbols copied from KiCad's official
libraries; the board is built with KiCad's own pcbnew API, so footprints, pads and 3D models are
exactly the library's. Every track is routed to the pads' real positions.
"""
from __future__ import annotations

import json
import math
import os
import re
import shutil
import sys
import uuid as uuidlib
from pathlib import Path

import pcbnew

HERE = Path(__file__).resolve().parent
SYMBOLS = Path("/usr/share/kicad/symbols")
FOOTPRINTS = Path("/usr/share/kicad/footprints")
NAME = "devkitc-shield"

# Stable UUIDs: regenerating gives the same files (uuid5 from a name).
NS = uuidlib.UUID("5b0e4f8e-3a52-4c55-9d61-6b1c1e0a2f10")


def uid(*parts: object) -> str:
    return str(uuidlib.uuid5(NS, "/".join(map(str, parts))))


# ---------------------------------------------------------------------------- the circuit
# The DevKitC-1 headers as the board pack lists them (packs/boards/esp32-s3-devkitc1/board.json).
J1_PINS = ["3V3", "3V3", "RST", "4", "5", "6", "7", "15", "16", "17", "18", "8", "3", "46", "9",
           "10", "11", "12", "13", "14", "5V", "GND"]
J3_PINS = ["GND", "43", "44", "1", "2", "42", "41", "40", "39", "38", "37", "36", "35", "0", "45",
           "48", "47", "21", "20", "19", "GND", "GND"]
SIGNALS = {"4": "GPIO4_BTN", "5": "GPIO5_LED", "8": "I2C_SDA", "9": "I2C_SCL"}


def header_nets(pins: list[str]) -> dict[str, str]:
    nets = {}
    for n, name in enumerate(pins, 1):
        nets[str(n)] = {"3V3": "+3V3", "GND": "GND"}.get(name) or SIGNALS.get(name, "NC")
    return nets


# ref: (lib_id, value, footprint, schematic position, rotation, {pin: net})
PARTS = {
    "J1": ("Connector_Generic:Conn_01x22", "DevKitC J1", "Connector_PinSocket_2.54mm:PinSocket_1x22_P2.54mm_Vertical",
           (60.96, 81.28), 0, header_nets(J1_PINS)),
    "J3": ("Connector_Generic:Conn_01x22", "DevKitC J3", "Connector_PinSocket_2.54mm:PinSocket_1x22_P2.54mm_Vertical",
           (111.76, 81.28), 0, header_nets(J3_PINS)),
    # Pull-ups: pin 1 (top) to 3V3, pin 2 (bottom) to the line they pull up.
    "R1": ("Device:R", "470", "Resistor_SMD:R_0805_2012Metric", (157.48, 43.18), 0, {"1": "GPIO5_LED", "2": "LED_A"}),
    "D1": ("Device:LED", "red", "LED_SMD:LED_0805_2012Metric", (157.48, 71.12), 90, {"2": "LED_A", "1": "GND"}),
    "R2": ("Device:R", "10k", "Resistor_SMD:R_0805_2012Metric", (195.58, 43.18), 0, {"1": "+3V3", "2": "GPIO4_BTN"}),
    "SW1": ("Switch:SW_Push", "button", "Button_Switch_THT:SW_PUSH_6mm", (195.58, 71.12), 270, {"1": "GPIO4_BTN", "2": "GND"}),
    "R3": ("Device:R", "2k2", "Resistor_SMD:R_0805_2012Metric", (157.48, 111.76), 0, {"1": "+3V3", "2": "I2C_SDA"}),
    "R4": ("Device:R", "2k2", "Resistor_SMD:R_0805_2012Metric", (175.26, 111.76), 0, {"1": "+3V3", "2": "I2C_SCL"}),
    "C1": ("Device:C", "100n", "Capacitor_SMD:C_0805_2012Metric", (195.58, 111.76), 0, {"1": "+3V3", "2": "GND"}),
    "J2": ("Connector_Generic:Conn_01x04", "Qwiic I2C", "Connector_JST:JST_SH_SM04B-SRSS-TB_1x04-1MP_P1.00mm_Horizontal",
           (233.68, 111.76), 0, {"1": "GND", "2": "+3V3", "3": "I2C_SDA", "4": "I2C_SCL"}),
}
# Longer stubs where two power symbols would sit on neighbouring pins.
STUBS = {("J1", "2"): 7.62, ("J3", "22"): 7.62, ("J2", "1"): 17.78, ("J2", "2"): 12.7}
# Pad roles of the pull-ups on the board (the schematic's pin numbers).
PULL_SIGNAL, PULL_SUPPLY = "2", "1"


# ---------------------------------------------------------------------------- S-expressions
TOKEN = re.compile(r'\s*(?:(\()|(\))|"((?:[^"\\]|\\.)*)"|([^\s()"]+))')


def parse(text: str):
    stack: list[list] = [[]]
    pos = 0
    while True:
        m = TOKEN.match(text, pos)
        if not m or m.end() == pos:
            break
        pos = m.end()
        if m.group(1):
            stack.append([])
        elif m.group(2):
            done = stack.pop()
            stack[-1].append(done)
        elif m.group(3) is not None:
            stack[-1].append(("str", m.group(3)))
        else:
            stack[-1].append(m.group(4))
    return stack[0][0]


def raw_block(text: str, start: int) -> str:
    """The balanced (…) block that starts at text[start]."""
    depth = 0
    i = start
    in_str = False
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
    raise ValueError("unbalanced")


LIB_TEXT: dict[str, str] = {}


def lib_symbol(lib_id: str) -> tuple[str, list]:
    """The library's symbol, renamed to its lib_id for the schematic's cache, and parsed."""
    lib, name = lib_id.split(":")
    text = LIB_TEXT.setdefault(lib, (SYMBOLS / f"{lib}.kicad_sym").read_text())
    m = re.search(r'\n\t\(symbol "' + re.escape(name) + '"\n', text)
    if not m:
        raise KeyError(lib_id)
    block = raw_block(text, m.start() + 2)
    if "(extends" in block[:400]:
        raise ValueError(f"{lib_id} extends another symbol: pick a standalone one")
    renamed = block.replace(f'(symbol "{name}"', f'(symbol "{lib_id}"', 1)
    return renamed, parse(block)


def pins_of(tree: list) -> dict[str, tuple[float, float, float]]:
    """pin number → (x, y, angle) in the symbol's own coordinates (y up)."""
    pins: dict[str, tuple[float, float, float]] = {}

    def walk(node):
        if isinstance(node, list) and node and node[0] == "pin":
            at = next(n for n in node if isinstance(n, list) and n[0] == "at")
            number = next(n for n in node if isinstance(n, list) and n[0] == "number")
            pins[number[1][1]] = (float(at[1]), float(at[2]), float(at[3]) if len(at) > 3 else 0.0)
        elif isinstance(node, list):
            for child in node:
                walk(child)

    walk(tree)
    return pins


def q(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"') + '"'


def fmt(v: float) -> str:
    s = f"{v:.4f}".rstrip("0").rstrip(".")
    return "0" if s in ("-0", "") else s


def place(x: float, y: float, angle: float, at: tuple[float, float]) -> tuple[float, float]:
    """Symbol coordinates (y up) → sheet coordinates (y down) for a symbol at `at`, rotated."""
    a = math.radians(angle)
    px = x * math.cos(a) - y * math.sin(a)
    py = x * math.sin(a) + y * math.cos(a)
    return (round(at[0] + px, 2), round(at[1] - py, 2))


# ---------------------------------------------------------------------------- schematic
def schematic(project: str) -> str:
    root = uid(project, "root")
    caches: dict[str, str] = {}
    body: list[str] = []
    power_n = 0

    def prop(name: str, value: str, at: tuple[float, float], hide: bool = False, angle: float = 0) -> str:
        hidden = " (hide yes)" if hide else ""
        return (f"\t\t(property {q(name)} {q(value)} (at {fmt(at[0])} {fmt(at[1])} {fmt(angle)})"
                f"{hidden} (effects (font (size 1.27 1.27))))")

    def symbol(lib_id: str, ref: str, value: str, footprint: str, at, angle: float, power: bool = False,
               value_at=None) -> None:
        if lib_id not in caches:
            caches[lib_id] = lib_symbol(lib_id)[0]
        pins = pins_of(lib_symbol(lib_id)[1])
        key = uid(project, "sym", ref)
        lines = [
            f'\t(symbol (lib_id {q(lib_id)}) (at {fmt(at[0])} {fmt(at[1])} {fmt(angle)}) (unit 1)',
            "\t\t(exclude_from_sim no) (in_bom " + ("no" if power else "yes") + ") (on_board "
            + ("no" if power else "yes") + ") (dnp no)",
            f"\t\t(uuid {q(key)})",
            # Field angles are the symbol's, so the text reads horizontally whatever the rotation.
            prop("Reference", ref, (at[0] + 3.81, at[1] - 1.27), hide=power, angle=angle),
            prop("Value", value, value_at or (at[0] + 3.81, at[1] + 1.27), hide=power and value_at is None, angle=angle),
            prop("Footprint", footprint, at, hide=True),
            prop("Datasheet", "~", at, hide=True),
            prop("Description", "", at, hide=True),
        ]
        lines += [f'\t\t(pin {q(n)} (uuid {q(uid(project, "pin", ref, n))}))' for n in pins]
        lines.append(f'\t\t(instances (project {q(project)} (path {q("/" + root)} (reference {q(ref)}) (unit 1))))')
        lines.append("\t)")
        body.append("\n".join(lines))

    def wire(a, b) -> None:
        body.append(f"\t(wire (pts (xy {fmt(a[0])} {fmt(a[1])}) (xy {fmt(b[0])} {fmt(b[1])})) "
                    f"(stroke (width 0) (type default)) (uuid {q(uid(project, 'wire', a, b))}))")

    def power(net: str, at, outward: float) -> None:
        nonlocal power_n
        power_n += 1
        lib_id = "power:GND" if net == "GND" else "power:+3V3"
        angle = (outward - (270 if net == "GND" else 90)) % 360
        rad = math.radians(outward)
        label = (round(at[0] + math.cos(rad) * 4.45, 2), round(at[1] - math.sin(rad) * 4.45, 2))
        symbol(lib_id, f"#PWR{power_n:02d}", net, "", at, angle, power=True, value_at=label)

    # The header powers the board: PWR_FLAGs tell ERC the two rails are driven.
    for net, at in (("+3V3", (25.4, 50.8)), ("GND", (25.4, 71.12))):
        power(net, at, 90 if net == "+3V3" else 270)
        power_n += 1
        symbol("power:PWR_FLAG", f"#FLG{power_n:02d}", "PWR_FLAG", "", at, 180 if net == "+3V3" else 0, power=True)

    for ref, (lib_id, value, footprint, at, angle, nets) in PARTS.items():
        symbol(lib_id, ref, value, footprint, at, angle)
        for number, (px, py, pa) in pins_of(lib_symbol(lib_id)[1]).items():
            net = nets.get(number, "NC")
            point = place(px, py, angle, at)
            if net == "NC":
                body.append(f"\t(no_connect (at {fmt(point[0])} {fmt(point[1])}) (uuid {q(uid(project, 'nc', ref, number))}))")
                continue
            outward = (pa + 180 + angle) % 360
            stub = STUBS.get((ref, number), 2.54)
            dx, dy = round(math.cos(math.radians(outward)) * stub, 2), -round(math.sin(math.radians(outward)) * stub, 2)
            end = (round(point[0] + dx, 2), round(point[1] + dy, 2))
            wire(point, end)
            if net in ("+3V3", "GND"):
                power(net, end, outward)
            else:
                # Labels read horizontally: to the left of a stub that points left, else to the right.
                justify = "right" if round(outward) % 360 == 180 else "left"
                label_angle = 0
                body.append(
                    f"\t(label {q(net)} (at {fmt(end[0])} {fmt(end[1])} {label_angle}) (fields_autoplaced yes)"
                    f" (effects (font (size 1.27 1.27)) (justify {justify} bottom)) (uuid {q(uid(project, 'label', ref, number))}))"
                )

    notes = [
        ((40.64, 20.32), "ESP32-S3-DevKitC-1 carrier: the DevKitC plugs into J1 and J3 (rows 25.40 mm apart)."),
        ((40.64, 25.4), "I2C pull-ups: Rp 0.97k…3.54k for 3.3 V, 3 mA, 300 ns and 100 pF (handbook, I2C mini-tutorial)."),
        ((40.64, 30.48), "LED: (3.3 V - 2.0 V) / 470 R ≈ 2.8 mA. Button: 10k pull-up to 3V3, press = LOW."),
    ]
    for (x, y), text in notes:
        body.append(f"\t(text {q(text)} (exclude_from_sim no) (at {fmt(x)} {fmt(y)} 0) "
                    f"(effects (font (size 1.524 1.524)) (justify left bottom)) (uuid {q(uid(project, 'note', text))}))")

    cache = "\n".join("\t\t" + block.replace("\n", "\n\t") for block in caches.values())
    return "\n".join([
        "(kicad_sch",
        "\t(version 20250114)",
        '\t(generator "embedded-ia-generate")',
        '\t(generator_version "10.0")',
        f"\t(uuid {q(root)})",
        '\t(paper "A4")',
        "\t(title_block",
        '\t\t(title "ESP32-S3-DevKitC-1 shield")',
        '\t\t(date "2026-12-03")',
        '\t\t(rev "1")',
        '\t\t(company "Embedded IA · PCB handbook v12 reference project (MIT)")',
        '\t\t(comment 1 "2 layers, 1.6 mm FR-4, 0.2 mm clearance, 0.25 mm tracks")',
        "\t)",
        "\t(lib_symbols",
        cache,
        "\t)",
        *body,
        "\t(sheet_instances (path \"/\" (page \"1\")))",
        "\t(embedded_fonts no)",
        ")",
        "",
    ])


# ---------------------------------------------------------------------------- board
MM = pcbnew.FromMM


def v(x: float, y: float):
    return pcbnew.VECTOR2I(MM(x), MM(y))


# Board placement (mm). The DevKitC sits over J1/J3; the parts live in the free strip to the left.
X0, Y0 = 95.0, 100.0
J1_AT, J3_AT = (120.0, 105.0), (145.4, 105.0)
LAYOUT = {
    "J1": (J1_AT, 0), "J3": (J3_AT, 0),
    "SW1": ((100.0, 106.0), 0),
    "R2": ((111.0, 112.62), 180),
    "R1": ((112.0, 115.16), 180),
    "D1": ((107.0, 115.16), 0),
    "R3": ((112.0, 131.2), 90),
    "R4": ((108.0, 138.8), 90),
    "C1": ((107.0, 152.0), 0),
    "J2": ((102.0, 159.0), 0),
}
OUTLINE = (X0, Y0, 151.0, 163.0)


def stable_uuids(b: pcbnew.BOARD, project: str) -> None:
    """KiCad gives every new item a random UUID and saves footprints sorted by it: name each item
    from its place on the board instead, so regenerating writes the same file."""
    def put(item, *key: object) -> None:
        item.SetUuidDirect(pcbnew.KIID(uid(project, "pcb", *key)))

    for fp in b.GetFootprints():
        ref = fp.GetReference()
        put(fp, "fp", ref)
        for i, pad in enumerate(fp.Pads()):
            put(pad, "fp", ref, "pad", i)
        for i, field in enumerate(fp.GetFields()):
            put(field, "fp", ref, "field", i)
        for i, item in enumerate(fp.GraphicalItems()):
            put(item, "fp", ref, "gfx", i)
        for i, zone in enumerate(fp.Zones()):
            put(zone, "fp", ref, "zone", i)
    for i, track in enumerate(b.GetTracks()):
        put(track, "track", i)
    for i, zone in enumerate(b.Zones()):
        put(zone, "zone", i)
    for i, drawing in enumerate(b.GetDrawings()):
        put(drawing, "drawing", i)


def board(project: str, drc_error: bool) -> pcbnew.BOARD:
    b = pcbnew.NewBoard(str(HERE / project / f"{project}.kicad_pcb"))
    ds = b.GetDesignSettings()
    ds.SetCopperLayerCount(2)
    nc = ds.m_NetSettings.GetDefaultNetclass()
    nc.SetClearance(MM(0.2))
    nc.SetTrackWidth(MM(0.25))
    nc.SetViaDiameter(MM(0.6))
    nc.SetViaDrill(MM(0.3))

    nets: dict[str, pcbnew.NETINFO_ITEM] = {}

    def net(name: str) -> pcbnew.NETINFO_ITEM:
        full = name if name in ("+3V3", "GND") or name.startswith("unconnected-") else "/" + name
        if full not in nets:
            nets[full] = pcbnew.NETINFO_ITEM(b, full)
            b.Add(nets[full])
        return nets[full]

    fps: dict[str, pcbnew.FOOTPRINT] = {}
    for ref, (lib_id, value, footprint, _at, _angle, pin_nets) in PARTS.items():
        lib, name = footprint.split(":")
        fp = pcbnew.FootprintLoad(str(FOOTPRINTS / f"{lib}.pretty"), name)
        fp.SetFPID(pcbnew.LIB_ID(lib, name))
        fp.SetReference(ref)
        fp.SetValue(value)
        (x, y), rot = LAYOUT[ref]
        fp.SetPosition(v(x, y))
        fp.SetOrientationDegrees(rot)
        fp.SetPath(pcbnew.KIID_PATH("/" + uid(project, "sym", ref)))
        for pad in fp.Pads():
            n = pin_nets.get(pad.GetNumber(), "NC")
            if n != "NC":
                pad.SetNet(net(n))
            elif lib_id.startswith("Connector_Generic:Conn_01x") and pad.GetNumber().isdigit():
                # The name eeschema gives a no-connect pin's own net, so the parity check agrees.
                num = pad.GetNumber()
                pad.SetNet(net(f"unconnected-({ref}-Pin_{num}-Pad{num})"))
        b.Add(fp)
        fps[ref] = fp

    def pad(ref: str, number: str, which: int = 0):
        p = [p for p in fps[ref].Pads() if p.GetNumber() == number][which].GetPosition()
        return (pcbnew.ToMM(p.x), pcbnew.ToMM(p.y))

    def track(points, name: str, layer=pcbnew.F_Cu, width: float = 0.25) -> None:
        for a, c in zip(points, points[1:]):
            t = pcbnew.PCB_TRACK(b)
            t.SetStart(v(*a))
            t.SetEnd(v(*c))
            t.SetWidth(MM(width))
            t.SetLayer(layer)
            t.SetNet(net(name))
            b.Add(t)

    def via(at, name: str) -> None:
        t = pcbnew.PCB_VIA(b)
        t.SetPosition(v(*at))
        t.SetWidth(MM(0.6))
        t.SetDrill(MM(0.3))
        t.SetNet(net(name))
        b.Add(t)

    # Pull-ups stand vertically off their line: the signal pad must face the line (below).
    for ref in ("R3", "R4"):
        if pad(ref, PULL_SIGNAL)[1] < pad(ref, PULL_SUPPLY)[1]:
            fps[ref].SetOrientationDegrees(270)
    # R2 lies on the button line: its signal pad faces J1.
    if pad("R2", PULL_SIGNAL)[0] < pad("R2", PULL_SUPPLY)[0]:
        fps["R2"].SetOrientationDegrees(0)

    # Button: J1.4 → R2.1, and a branch up to SW1.1.
    j14 = pad("J1", "4")
    junction = (113.5, j14[1])
    sw1 = pad("SW1", "1", 1)
    track([j14, junction], "GPIO4_BTN")
    track([junction, pad("R2", PULL_SIGNAL)], "GPIO4_BTN")
    track([junction, (junction[0], sw1[1]), sw1], "GPIO4_BTN")
    # The switch's two pad-1 legs are joined inside it, but the board must join them too.
    track([sw1, pad("SW1", "1", 0)], "GPIO4_BTN")
    # LED: J1.5 → R1 → D1 anode (pad 2); the cathode (pad 1) meets the GND pour.
    track([pad("J1", "5"), pad("R1", "1")], "GPIO5_LED")
    track([pad("R1", "2"), pad("D1", "2")], "LED_A")
    # I2C: each line runs left, then down to the Qwiic connector; the pull-ups hang off it.
    sda_x, scl_x = pad("J2", "3")[0], pad("J2", "4")[0]
    j112, j115 = pad("J1", "12"), pad("J1", "15")
    r3, r4 = pad("R3", PULL_SIGNAL), pad("R4", PULL_SIGNAL)
    track([j112, (r3[0], j112[1])], "I2C_SDA")
    track([(r3[0], j112[1]), (sda_x, j112[1]), (sda_x, pad("J2", "3")[1])], "I2C_SDA")
    track([r3, (r3[0], j112[1])], "I2C_SDA")
    track([j115, (r4[0], j115[1])], "I2C_SCL")
    if drc_error:
        # The known defect: a jog that brings SCL 0.1 mm from SDA (clearance 0.2 mm).
        close = sda_x + 0.35
        track([(r4[0], j115[1]), (scl_x, j115[1]), (scl_x, 144.0), (close, 144.6), (close, 150.0),
               (scl_x, 150.6), (scl_x, pad("J2", "4")[1])], "I2C_SCL")
    else:
        track([(r4[0], j115[1]), (scl_x, j115[1]), (scl_x, pad("J2", "4")[1])], "I2C_SCL")
    track([r4, (r4[0], j115[1])], "I2C_SCL")

    # 3V3: a bus on B.Cu from J1.1/J1.2, with a via up to each pad that needs it.
    bus_x = 117.0
    stops = []
    for ref in ("R2", "R3", "R4"):
        p = pad(ref, PULL_SUPPLY)
        at = (p[0], p[1] - 1.75) if ref != "R2" else (p[0], p[1] - 1.7)
        via(at, "+3V3")
        track([p, at], "+3V3")
        stops.append(at)
    j2_3v3 = pad("J2", "2")
    j2_via = (j2_3v3[0], 155.0)
    c1_3v3 = pad("C1", "1")
    c1_via = (c1_3v3[0], 155.0)
    for at, p in ((j2_via, j2_3v3), (c1_via, c1_3v3)):
        via(at, "+3V3")
        track([p, at], "+3V3")
    track([pad("J1", "1"), (bus_x, pad("J1", "1")[1])], "+3V3", pcbnew.B_Cu, 0.4)
    track([pad("J1", "2"), (bus_x, pad("J1", "2")[1])], "+3V3", pcbnew.B_Cu, 0.4)
    ys = sorted({pad("J1", "1")[1], pad("J1", "2")[1], *(s[1] for s in stops), 155.0})
    track([(bus_x, y) for y in ys], "+3V3", pcbnew.B_Cu, 0.4)
    for s in stops:
        track([(bus_x, s[1]), s], "+3V3", pcbnew.B_Cu, 0.4)
    track([(bus_x, 155.0), c1_via, j2_via], "+3V3", pcbnew.B_Cu, 0.4)

    # GND: a pour on both layers, stitched at the corners and next to the SMD grounds.
    x1, y1, x2, y2 = OUTLINE
    for at in ((x1 + 2, y1 + 2), (x2 - 2, y1 + 2), (x1 + 2, y2 - 2), (x2 - 2, y2 - 2), (132.7, 120.0),
               (132.7, 145.0), (104.5, 117.5), (109.5, 154.0), (98.0, 155.5)):
        via(at, "GND")
    for layer in (pcbnew.F_Cu, pcbnew.B_Cu):
        z = pcbnew.ZONE(b)
        z.SetLayer(layer)
        z.SetNet(net("GND"))
        z.SetLocalClearance(MM(0.3))
        z.SetMinThickness(MM(0.25))
        z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
        outline = z.Outline()
        outline.NewOutline()
        for x, y in ((x1 + 0.5, y1 + 0.5), (x2 - 0.5, y1 + 0.5), (x2 - 0.5, y2 - 0.5), (x1 + 0.5, y2 - 0.5)):
            outline.Append(MM(x), MM(y))
        b.Add(z)

    rect = pcbnew.PCB_SHAPE(b)
    rect.SetShape(pcbnew.SHAPE_T_RECT)
    rect.SetStart(v(x1, y1))
    rect.SetEnd(v(x2, y2))
    rect.SetLayer(pcbnew.Edge_Cuts)
    rect.SetWidth(MM(0.1))
    b.Add(rect)

    # J1 pin 1 (3V3) is at the module's antenna end; the USB ports sit by pins 21-22 (5V, GND).
    for text, at, size, angle in (("ANTENNA END", (132.7, 102.5), 1.0, 0), ("USB END", (132.7, 160.5), 1.0, 0),
                                  ("EMBEDDED IA  DevKitC-1 shield v1", (132.7, 131.0), 1.5, 90)):
        t = pcbnew.PCB_TEXT(b)
        t.SetText(text)
        t.SetPosition(v(*at))
        t.SetLayer(pcbnew.F_SilkS)
        t.SetTextSize(v(size, size))
        t.SetTextThickness(MM(size * 0.15))
        t.SetTextAngleDegrees(angle)
        b.Add(t)
    # References of the small parts, clear of their neighbours' pads.
    for ref, at in (("R2", (115.2, 111.2)), ("R1", (112.0, 117.0)), ("D1", (107.0, 117.0))):
        fps[ref].Reference().SetPosition(v(*at))

    pcbnew.ZONE_FILLER(b).Fill(b.Zones())
    stable_uuids(b, project)
    return b


def project_file(project: str) -> str:
    return json.dumps({
        "board": {"design_settings": {"rules": {"min_clearance": 0.2, "min_track_width": 0.2, "min_via_diameter": 0.5,
                                                "min_through_hole_diameter": 0.3}}},
        "meta": {"filename": f"{project}.kicad_pro", "version": 3},
        "net_settings": {"classes": [{"name": "Default", "clearance": 0.2, "track_width": 0.25,
                                      "via_diameter": 0.6, "via_drill": 0.3}], "meta": {"version": 4}},
    }, indent=2) + "\n"


def generate(project: str, drc_error: bool) -> None:
    out = HERE / project
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir()
    (out / f"{project}.kicad_pro").write_text(project_file(project))
    (out / f"{project}.kicad_sch").write_text(schematic(project))
    b = board(project, drc_error)
    pcbnew.SaveBoard(str(out / f"{project}.kicad_pcb"), b)
    print(f"{project}: {len(b.GetFootprints())} footprints, {len(b.GetTracks())} tracks and vias, "
          f"{b.GetNetCount() - 1} nets")


if __name__ == "__main__":
    os.chdir(HERE)
    generate(NAME, drc_error=False)
    generate(f"{NAME}-drc-error", drc_error=True)
    sys.exit(0)
