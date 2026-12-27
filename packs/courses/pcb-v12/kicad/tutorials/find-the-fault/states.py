"""«Find the fault»: the fifteen failure modes of Chapter 16 and the eight cases of Chapter 15, each as two boards.

<case>-wrong has one fault, put there on purpose; <case>-right is the same board without it. Where a
tutorial already has the design, this file changes one thing in it; the rest are small boards of a few
parts. Most faults pass ERC and DRC: that is the point of the chapter, and cases.json says which do not.
Teaching designs: nobody has built them.
"""
from __future__ import annotations

import importlib.util
import re
from collections.abc import Callable
from pathlib import Path

import kit
import node
import pcbnew
from kit import Design, Part, Sheet, netlist, sheets
from node import R, C, c, r, u
from stepkit import State, cli

HERE = Path(__file__).resolve().parent
TERM = "TerminalBlock_Phoenix:TerminalBlock_Phoenix_PT-1,5-2-3.5-H_1x02_P3.50mm_Horizontal"
HEADER = "Connector_PinHeader_2.54mm:PinHeader_1x{:02d}_P2.54mm_Vertical"
Hook = Callable[[Design], None]


def _tutorial(name: str, before_done: Hook | None = None, **changes):
    """A fresh copy of another tutorial's states.py with some of its constants changed, and a hook before the zones fill."""
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE.parent / name / "states.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for key, value in changes.items():
        assert hasattr(module, key), (name, key)
        setattr(module, key, value)
    if before_done:
        class Changed(Design):
            def done(self, fill: bool = True) -> pcbnew.BOARD:
                before_done(self)
                return super().done(fill)
        module.Design = Changed
    return module


# ------------------------------------------------------------------ designs of the tutorials, with one change
def m01(wrong: bool, name: str, scratch: Path) -> State:
    """Telemetry_Node's placement; the wrong one has the regulator across the board and the sensor in its place."""
    main, others, parts = node.comps(name)
    place, refs = dict(node.PLACE), dict(node.REFS)
    if wrong:
        for a in ("D1", "C1", "U1", "C2"):
            for table in (place, refs):
                dx, dy = (26.6, 28.0) if a == "D1" else (36.4, 20.6)
                table[a] = (table[a][0] + dx, table[a][1] + dy, *table[a][2:])
        for a in ("U3", "C7"):
            for table in (place, refs):
                table[a] = (table[a][0] - 37.0, table[a][1] - 21.4, *table[a][2:])
        # The room this leaves between the connector and the module goes to the button.
    d = Design(name, parts, node.BOX, place, layers=4, scratch=scratch, refs=refs)
    return State(sch=main, sheets=others, board=d.done(), minimum=node.MINIMUM, stackup=kit.stackup())


def m04(wrong: bool, name: str, scratch: Path) -> State:
    def bare(d: Design) -> None:
        # Without copper on top, the bus is seen over its plane.
        for z in [z for z in d.zones if z.GetLayer() == pcbnew.F_Cu]:
            d.b.Delete(z)
        d.track([(145.85, 126.4), (152.15, 126.4)], "GND", 0.4)
    t = _tutorial("gnd-return")
    done = t.node.board

    def board(*args):
        d = done(*args)
        finish = d.done
        d.done = lambda: (bare(d), finish())[1]
        return d
    t.node.board = board
    try:
        return t._state(name, scratch, cut=wrong)
    finally:
        t.node.board = done


def m05(wrong: bool, name: str, scratch: Path) -> State:
    def split(d: Design) -> None:
        for layer in "FB":
            d.zone(None, layer, [(128.3, 101.9), (129.5, 101.9), (129.5, 119.4), (128.3, 119.4)], keepout=True, name="AGND_DGND")
    return _tutorial("adc-filter", split if wrong else None)._state(name, scratch, board="done")


def m06(wrong: bool, name: str, scratch: Path) -> State:
    def islands(d: Design) -> None:
        # Copper that somebody added to fill a corner: it belongs to no net and touches nothing.
        z = d.zone("GND", "F", [(101, 118), (112.4, 118), (112.4, 123), (101, 123)], priority=5, name="FILL")
        z.SetNetCode(0)
    return _tutorial("i2c-front-end", islands if wrong else None)._state(name, scratch, points=True)


def m07(wrong: bool, name: str, scratch: Path) -> State:
    main, others, parts = node.comps(name)
    d = node.board(name, scratch, parts)
    node.route(d)
    if not wrong:
        node.stitch(d)
    node.planes(d)
    return State(sch=main, sheets=others, board=d.done(), minimum=node.MINIMUM, stackup=kit.stackup())


def m08(wrong: bool, name: str, scratch: Path) -> State:
    return _tutorial("buck-layout").STATES["k1-rev-a" if wrong else "k5-rev-b"](name, scratch)


def m09(wrong: bool, name: str, scratch: Path) -> State:
    return _tutorial("adc-noise").STATES["n2-rev-a" if wrong else "n4-rev-b"](name, scratch)


def m10(wrong: bool, name: str, scratch: Path) -> State:
    s = _tutorial("rf-line", **({"W": 0.15} if wrong else {}))._state(name, scratch, board="yes", line=True, rest=True, window=True)
    s.minimum["min_track_width"] = 0.15
    return s


def m12(wrong: bool, name: str, scratch: Path) -> State:
    t = _tutorial("thermal-vias")
    return t._state(name, scratch, routed=True, vias=() if wrong else t.ARRAY, planes=True)


def m14(wrong: bool, name: str, scratch: Path) -> State:
    def top(d: Design) -> None:
        d.zone("GND", "F")
        d.stitch("GND", [(102, 102), (134, 102), (102, 122), (130, 120), (114, 119), (122, 120), (114.6, 107), (122.8, 107), (126.4, 107.5)], 1.5)
    return _tutorial("i2c-front-end", top if wrong else None)._state(name, scratch, points=not wrong)


def c02(wrong: bool, name: str, scratch: Path) -> State:
    """The ADC board with a PWM line that only passes by."""
    t = _tutorial("adc-filter")
    base = t._sheet

    def sheet() -> Sheet:
        s = base()
        s.parts["J3"] = Part("Connector_Generic:Conn_01x01", "PWM in", HEADER.format(1), u(76, 48), {"1": "PWM"}, text=(2.54, 0))
        s.parts["J4"] = Part("Connector_Generic:Conn_01x01", "PWM out", HEADER.format(1), u(76, 54), {"1": "PWM"}, text=(2.54, 0))
        return s

    def pwm(d: Design) -> None:
        way = [(103.6, 119.0), (105.6, 117.0), (105.6, 113.4), (106.1, 112.9), (111.2, 112.9), (111.6, 113.3), (111.6, 117.6), (113.6, 119.6)] if wrong else [(103.6, 119.6)]
        d.track(["J3.1", *way, "J4.1"], "PWM")

    t = _tutorial("adc-filter", pwm, _sheet=sheet, PLACE=t.PLACE | {"J3": (103.4, 119.4, 0), "J4": (131.4, 119.6, 0)}, REFS=t.REFS | {"J3": (106, 120.6), "J4": (134, 119.6)})
    route = t.Design.route
    t.Design.route = lambda self, only=None, skip=(), **more: route(self, only, [*skip, "PWM"], **more)
    return t._state(name, scratch, board="done")


def c03(wrong: bool, name: str, scratch: Path) -> State:
    t = _tutorial("i2c-front-end")
    base = t._sheet

    def sheet(*args) -> Sheet:
        s = base(*args)
        for ref in ("R1", "R2"):
            s.parts[ref].value = "10k" if wrong else "1k2"
        s.notes = [(u(9, 15), "Bus: 400 kHz, 3.3 V. Cable at J1: 2 m, 100 pF per metre (an assumption: measure yours)."),
                   (u(9, 17), "200 pF of cable and 50 pF of chips and tracks: 250 pF in all."), *s.notes[2:]]
        return s
    return _tutorial("i2c-front-end", _sheet=sheet)._state(name, scratch, points=True)


def c05(wrong: bool, name: str, scratch: Path) -> State:
    t = _tutorial("usb-pair")
    if wrong:
        pair = t._pair

        def loose(d: Design) -> None:
            pair(d)
            # D- leaves its partner after the protector and comes back: the pair stops being one.
            y = t.Y + (t.W + t.GAP) / 2
            for item in list(d.b.GetTracks()):
                a, b = item.GetStart(), item.GetEnd()
                if item.GetClass() == "PCB_TRACK" and item.GetNetname().endswith("USB_D-") and a.y == b.y == pcbnew.FromMM(round(y, 6)) and min(a.x, b.x) > pcbnew.FromMM(116):
                    x0, x1 = sorted((pcbnew.ToMM(a.x), pcbnew.ToMM(b.x)))
                    d.b.Delete(item)
                    d.track([(x0, y), (x0 + 0.4, y), (x0 + 1.4, y + 2.2), (x1 - 1.4, y + 2.2), (x1 - 0.4, y), (x1, y)], "USB_D-", t.W)
        t._pair = loose
    return t._state(name, scratch, board="done", rules=True)


def c06(wrong: bool, name: str, scratch: Path) -> State:
    t = _tutorial("buck-layout")
    if wrong:
        zone = Design.zone

        class Wide(Design):
            def zone(self, net, layer, poly=None, **more):
                if net == "SW":
                    poly = [(110, 99), (127.6, 99), (127.6, 111.2), (125.8, 111.4), (125.8, 112.4), (121.6, 112.4), (121.6, 111.6), (117.6, 111.2), (110, 111.2)]
                return zone(self, net, layer, poly, **more)
        t.Design = Wide
    return t.STATES["k5-rev-b"](name, scratch)


# ------------------------------------------------------------------ small boards of a few parts
def _mini(name: str, scratch: Path, sheet: Sheet, box, place: dict, refs: dict, draw: Hook, **more) -> State:
    main, others = sheets(name, sheet)
    d = Design(name, netlist(name, main, others), box, place, scratch=scratch, refs=refs)
    draw(d)
    return State(sch=main, sheets=others, board=d.done(), **more)


def _chip(cap: str = C) -> Sheet:
    """A small microcontroller, its capacitor and its connector: enough for five of the cases."""
    return Sheet("A small microcontroller and its capacitor", rails=frozenset({"GND"}), parts={
        "J1": Part("Connector_Generic:Conn_01x04", "To the board", HEADER.format(4), u(14, 30), {"1": "5V", "2": "GND", "3": "TX", "4": "RX"}, 180, text=(-3.81, -8.89), stubs={"2": 7.62}),
        "U1": Part("MCU_Microchip_ATtiny:ATtiny85-20S", "ATtiny85-20S", "Package_SO:SOIC-8_5.3x5.3mm_P1.27mm", u(36, 32),
                   {"1": "NC", "2": "NC", "3": "NC", "4": "GND", "5": "TX", "6": "RX", "7": "NC", "8": "5V"}, text=(5.08, -17.78)),
        "C1": c("100n", "5V", u(56, 32), cap),
    }, flags={"5V": u(20, 48), "GND": u(30, 48)}, notes=[(u(9, 13), "One 100 nF capacitor for the only supply pin of U1 (pin 8, with GND on pin 4).")])


CHIP_BOX = (100.0, 100.0, 126.0, 116.0)
CHIP = {"J1": (103.4, 104.2, 0), "U1": (114, 108, 0), "C1": (119.6, 105.4, 270)}
CHIP_REFS = {"J1": (103.4, 101.8), "U1": (114, 112), "C1": (121.6, 105.4)}


def _chip_nets(d: Design, supply: bool = True) -> None:
    if supply:
        d.track(["J1.1", (118.6, 104.2), (119.6, 104.625), "C1.1"], "5V", 0.4)
        d.track(["C1.1", (118.9, 105.2), "U1.8"], "5V", 0.4)
    assert not d.route(["TX", "RX"])


def m02(wrong: bool, name: str, scratch: Path) -> State:
    def draw(d: Design) -> None:
        if wrong:
            d.track(["J1.1", (116.6, 104.2), "U1.8"], "5V", 0.25)
            d.track(["U1.8", (123.4, 106.095), (123.4, 109.4), (121.6, 111.2), (121.6, 112.4), "C1.1"], "5V", 0.25)
        _chip_nets(d, not wrong)
        assert not d.drop("GND", pads=["U1.4", "C1.2"])
        d.zone("GND", "B")
    place, refs = (CHIP | {"C1": (122.4, 113.2, 0)}, CHIP_REFS | {"C1": (119.4, 113.2)}) if wrong else (CHIP, CHIP_REFS)
    return _mini(name, scratch, _chip(), CHIP_BOX, place, refs, draw)


def m13(wrong: bool, name: str, scratch: Path) -> State:
    """A 0402 with one pad in the ground copper: whole, or through thermal spokes."""
    def draw(d: Design) -> None:
        d.track(["J1.1", (118.6, 104.2), (119.6, 104.92), "C1.1"], "5V", 0.3)
        d.track(["C1.1", (118.6, 105.3), "U1.8"], "5V", 0.3)
        assert not d.route(["TX", "RX"])
        d.zone("GND", "F")
        d.zone("GND", "B")
        d.pad("U1.4").SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
        d.stitch("GND", [(102, 114), (110, 114), (124, 114), (124, 102), (124, 108)], 1.5)
        if wrong:
            d.pad("C1.2").SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
    return _mini(name, scratch, _chip("Capacitor_SMD:C_0402_1005Metric"), CHIP_BOX, CHIP, CHIP_REFS, draw)


def m15(wrong: bool, name: str, scratch: Path) -> State:
    """release/RevB: the board inside says which revision it is."""
    def draw(d: Design) -> None:
        _chip_nets(d)
        assert not d.drop("GND", pads=["U1.4", "C1.2"])
        d.zone("GND", "B")
        d.text("SERIAL NODE", (113.4, 101.6), 1.0)
        d.text("Rev A" if wrong else "Rev B", (121.6, 114.2), 1.2)
        block = d.b.GetTitleBlock()
        block.SetTitle("Serial node")
        block.SetRevision("B")
        d.b.SetTitleBlock(block)
        d.text("Folder: release/RevB", (113, 119), 1.4, layer=pcbnew.Cmts_User)

    def finish(folder: Path, project: str) -> None:
        out = folder / "release" / "RevB"
        out.mkdir(parents=True)
        cli("pcb", "export", "gerbers", "-l", "F.Cu,B.Cu,F.Mask,B.Mask,F.Paste,F.Silkscreen,B.Silkscreen,Edge.Cuts", "--no-protel-ext", "-o", str(out), str(folder / f"{project}.kicad_pcb"))
        cli("pcb", "export", "drill", "--format", "excellon", "-o", f"{out}/", str(folder / f"{project}.kicad_pcb"))
        date = "2026-01-01T12:00:00+00:00"
        for f in out.iterdir():
            text = re.sub(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:[+-]\d\d:?\d\d|Z)?", date, f.read_text())
            f.write_text(re.sub(r"(date|DATE) \d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d", rf"\1 {date[:10]} 12:00:00", text))
    return _mini(name, scratch, _chip(), CHIP_BOX, CHIP, CHIP_REFS, draw, finish=finish)


def c07(wrong: bool, name: str, scratch: Path) -> State:
    """The placement file turns U1 by 90°: the assembler's preview shows it on User.Drawings."""
    turn = 90 if wrong else 0

    def draw(d: Design) -> None:
        _chip_nets(d)
        assert not d.drop("GND", pads=["U1.4", "C1.2"])
        d.zone("GND", "B")
        for fp in d.fps.values():
            fp.Value().SetVisible(False)
        x, y, _ = CHIP["U1"]
        w, h = (6.2, 5.3) if wrong else (5.3, 6.2)
        d.rect((x - w / 2, y - h / 2, x + w / 2, y + h / 2), pcbnew.Dwgs_User, 0.25)
        dot = pcbnew.PCB_SHAPE(d.b)
        dot.SetShape(pcbnew.SHAPE_T_CIRCLE)
        cx, cy = (x - w / 2 + 0.9, y + h / 2 - 0.9) if wrong else (x - w / 2 + 0.9, y - h / 2 + 0.9)
        dot.SetCenter(kit.g.v(cx, cy))
        dot.SetEnd(kit.g.v(cx + 0.45, cy))
        dot.SetFilled(True)
        dot.SetLayer(pcbnew.Dwgs_User)
        d.b.Add(dot)

    def finish(folder: Path, project: str) -> None:
        out = folder / "assembly"
        out.mkdir()
        target = out / "positions.csv"
        cli("pcb", "export", "pos", "--format", "csv", "--units", "mm", "--smd-only", "-o", str(target), str(folder / f"{project}.kicad_pcb"))
        rows = target.read_text().splitlines()
        for i, row in enumerate(rows):
            cells = row.split(",")
            if cells[0].strip('"') == "U1":
                assert float(cells[5]) == 0, row
                cells[5] = f"{turn:.6f}"
                rows[i] = ",".join(cells)
        target.write_text("\n".join(rows) + "\n")
    return _mini(name, scratch, _chip(), CHIP_BOX, CHIP, CHIP_REFS, draw, finish=finish)


def m03(wrong: bool, name: str, scratch: Path) -> State:
    sheet = Sheet("12 V input, fuse and output: 3 A", rails=frozenset({"GND"}), parts={
        "J1": Part("Connector_Generic:Conn_01x02", "12 V in", TERM, u(14, 30), {"1": "VIN", "2": "GND"}, 180, text=(-3.81, -6.35)),
        "F1": Part("Device:Fuse", "4 A", "Fuse:Fuse_1812_4532Metric", u(30, 29), {"1": "VIN", "2": "VOUT"}, 90, text=(-2.54, -3.81)),
        "J2": Part("Connector_Generic:Conn_01x02", "3 A load", TERM, u(48, 30), {"1": "VOUT", "2": "GND"}, text=(3.81, 0)),
    }, flags={"VIN": u(22, 44), "GND": u(30, 44)}, notes=[(u(9, 13), "3 A from J1 to J2 and back. 35 um copper.")])

    def draw(d: Design) -> None:
        d.track(["J1.1", (109, 105), (109.6, 105.6), "F1.1"], "VIN", 2.5)
        y = d.at("F1.2")[1]
        if wrong:
            d.track(["F1.2", (117.5, y)], "VOUT", 2.5)
            d.track([(117.5, y), (127.5, y)], "VOUT", 0.25)
            d.track([(127.5, y), (128.4, y), (129, 105), "J2.1"], "VOUT", 2.5)
        else:
            d.track(["F1.2", (128.4, y), (129, 105), "J2.1"], "VOUT", 2.5)
        d.zone("GND", "B", solid=True)
    return _mini(name, scratch, sheet, (100.0, 98.0, 138.0, 113.0), {"J1": (105.5, 105, 270), "F1": (112.6, 105.6, 0), "J2": (132.6, 105, 90)},
                 {"J1": (109, 101.6), "F1": (112.6, 102.6), "J2": (127, 101.6)}, draw)


def m11(wrong: bool, name: str, scratch: Path) -> State:
    sheet = Sheet("5 V from outside: protection, regulator and output", rails=frozenset({"GND"}), parts={
        "J1": Part("Connector_Generic:Conn_01x02", "5 V outside", TERM, u(14, 30), {"1": "5V", "2": "GND"}, 180, text=(-3.81, -6.35)),
        "D1": Part("Device:D_TVS", "SMAJ5.0CA", "Diode_SMD:D_SMA", u(26, 34), {"1": "5V", "2": "GND"}, 90, text=(3.81, 0)),
        "C1": c("1u", "5V", u(36, 34)),
        "U1": Part("Regulator_Linear:AP2112K-3.3", "AP2112K-3.3", "Package_TO_SOT_SMD:SOT-23-5", u(50, 30), {"1": "5V", "3": "5V", "2": "GND", "4": "NC", "5": "3V3"}, text=(-5.08, -7.62)),
        "C2": c("1u", "3V3", u(64, 34)),
        "J2": Part("Connector_Generic:Conn_01x02", "3.3 V out", HEADER.format(2), u(74, 30), {"1": "3V3", "2": "GND"}, text=(3.81, 0)),
    }, flags={"5V": u(22, 48), "GND": u(30, 48)}, notes=[(u(9, 13), "D1 clamps what comes in through the cable of J1.")])
    place = {"J1": (105.5, 104.5, 270), "D1": (111.6, 106.2, 270), "C1": (116.4, 106, 270), "U1": (120.6, 106, 0), "C2": (125, 106, 270), "J2": (130.4, 104.6, 0)}
    refs = {"J1": (105.4, 100.4), "D1": (111.6, 102), "C1": (116.4, 103.4), "U1": (120.6, 103.4), "C2": (125, 103.4), "J2": (130.4, 102)}
    if wrong:
        place |= {"D1": (122, 113, 0)}
        refs |= {"D1": (122, 115.4)}

    def draw(d: Design) -> None:
        cy = d.at("C1.1")[1]
        if wrong:
            d.track(["J1.1", (107, 104.5), (107.8, cy), "C1.1"], "5V", 0.8)
            d.track(["C1.1", (115.4, cy), (114.6, 106), (114.6, 112), (115.6, 113), "D1.1"], "5V", 0.25)
        else:
            x, y = d.at("D1.1")
            d.track(["J1.1", (111, 104.5), (x, y)], "5V", 1.2)
            d.track(["D1.1", (113.4, y), (113.4 + abs(cy - y), cy), "C1.1"], "5V", 0.8)
        d.track(["C1.1", (118.6, cy), "U1.1"], "5V", 0.4)
        assert not d.route(["5V", "3V3"])
        assert not d.drop("GND", pads=["C1.2", "C2.2", "U1.2", "D1.2"])
        d.zone("GND", "B")
        if not wrong:
            for dx in (-0.9, 0.9):
                d.via((111.6 + dx, 110.4), "GND")
                d.track([d.at("D1.2"), (111.6 + dx, 110.4)], "GND", 0.6)
    return _mini(name, scratch, sheet, (100.0, 98.0, 134.0, 117.0), place, refs, draw)


def _motor() -> Sheet:
    return Sheet("A motor and a microcontroller on one supply", rails=frozenset({"GND"}), parts={
        "J1": Part("Connector_Generic:Conn_01x02", "5 V, 2 A", TERM, u(14, 30), {"1": "5V", "2": "GND"}, 180, text=(-3.81, -6.35)),
        "C2": Part("Device:C_Polarized", "100u", "Capacitor_SMD:CP_Elec_6.3x5.4", u(26, 34), {"1": "5V", "2": "GND"}, text=(3.81, 0)),
        "U1": Part("MCU_Microchip_ATtiny:ATtiny85-20S", "ATtiny85-20S", "Package_SO:SOIC-8_5.3x5.3mm_P1.27mm", u(44, 36),
                   {"1": "NC", "2": "NC", "3": "NC", "4": "GND", "5": "GATE", "6": "NC", "7": "NC", "8": "5V"}, text=(5.08, -17.78)),
        "C1": c("100n", "5V", u(62, 34)),
        "Q1": Part("Transistor_FET:AO3400A", "AO3400A", "Package_TO_SOT_SMD:SOT-23", u(76, 40), {"1": "GATE", "2": "GND", "3": "MOTOR"}, text=(5.08, 0)),
        "R1": r("100k", "GATE", "GND", u(68, 44)),
        "D1": Part("Device:D_Schottky", "SS14", "Diode_SMD:D_SMA", u(86, 32), {"1": "5V", "2": "MOTOR"}, 270, text=(3.81, 0)),
        "J2": Part("Connector_Generic:Conn_01x02", "Motor", TERM, u(98, 32), {"1": "5V", "2": "MOTOR"}, text=(3.81, 0)),
    }, flags={"5V": u(20, 50), "GND": u(28, 50)}, paper="A3", notes=[(u(9, 13), "The motor's current goes J1, J2, Q1 and back to J1. It must not go through U1's ground.")])


def c01(wrong: bool, name: str, scratch: Path) -> State:
    place = {"J1": (105.5, 106, 270), "C2": (114.4, 104.6, 0), "U1": (115, 115.4, 0), "C1": (120.6, 113.2, 270), "Q1": (127.6, 112.6, 0), "R1": (124, 116.2, 90), "D1": (126.8, 104.6, 180), "J2": (134.5, 106, 90)}
    refs = {"J1": (105.4, 101.2), "C2": (114.4, 100.4), "U1": (110, 111.4), "C1": (122.4, 113.2), "Q1": (127.6, 110.2), "R1": (122.4, 116.6), "D1": (126.8, 101.6), "J2": (135.6, 112.2)}

    def draw(d: Design) -> None:
        gnd = d.at("J1.2")
        s = d.at("Q1.2")
        pin = d.at("U1.4")
        if wrong:
            # The only way back for the motor: a thin track that also carries U1's ground.
            d.track(["J1.2", (gnd[0], pin[1]), "U1.4"], "GND", 0.3)
            d.track(["U1.4", (pin[0], 119.6), (126.0, 119.6), (126.0, s[1] + 0.4), "Q1.2"], "GND", 0.3)
        else:
            d.track(["J1.2", (gnd[0], 120.4), (126.2, 120.4), (126.2, s[1] + 0.2), "Q1.2"], "GND", 1.0)
            d.track([(pin[0], 120.4), "U1.4"], "GND", 0.4)
        d.widths = {"5V": 1.0, "MOTOR": 1.0, "GND": 0.4}
        left = d.route(["MOTOR", "5V", "GATE", "GND"])
        assert not left, left
    return _mini(name, scratch, _motor(), (100.0, 98.0, 140.0, 122.0), place, refs, draw)


def c04(wrong: bool, name: str, scratch: Path) -> State:
    sheet = Sheet("5 V input with its reservoir", rails=frozenset({"GND"}), parts={
        "J1": Part("Connector_Generic:Conn_01x02", "5 V in", TERM, u(14, 30), {"1": "5V", "2": "GND"}, 180, text=(-3.81, -6.35)),
        "C1": Part("Device:C_Polarized", "100u 16V", "Capacitor_SMD:CP_Elec_6.3x5.4", u(28, 34), {"1": "GND", "2": "5V"} if wrong else {"1": "5V", "2": "GND"}, text=(3.81, 0)),
        "J2": Part("Connector_Generic:Conn_01x02", "5 V out", HEADER.format(2), u(44, 30), {"1": "5V", "2": "GND"}, text=(3.81, 0)),
    }, flags={"5V": u(22, 46), "GND": u(30, 46)}, notes=[(u(9, 13), "C1 is an aluminium electrolytic: it has a + side.")])

    def draw(d: Design) -> None:
        d.text("+5V", (110.2, 104.5), 1.0)
        d.text("GND", (110.2, 108), 1.0)
        assert not d.route(["5V"])
        assert not d.drop("GND", pads=["C1.1" if wrong else "C1.2"], w=0.8)
        d.zone("GND", "B")
    return _mini(name, scratch, sheet, (100.0, 98.0, 130.0, 114.0), {"J1": (105.5, 104.5, 270), "C1": (118.2, 106.2, 0), "J2": (126.6, 104.6, 0)},
                 {"J1": (105.4, 100.4), "C1": (118.2, 101.6), "J2": (126.6, 102)}, draw)


def c08(wrong: bool, name: str, scratch: Path) -> State:
    """A USB-C receptacle whose mouth looks into the board."""
    sheet = Sheet("5 V from USB-C", rails=frozenset({"GND"}), parts={
        "J1": Part("Connector:USB_C_Receptacle_PowerOnly_6P", "USB-C, 5 V", "Connector_USB:USB_C_Receptacle_GCT_USB4125-xx-x_6P_TopMnt_Horizontal", u(14, 28),
                   {"A5": "CC1", "B5": "CC2", "A9": "VBUS", "B9": "VBUS", "A12": "GND", "B12": "GND", "SH": "GND"}, text=(-5.08, -10.16)),
        "R1": r("5k1", "CC1", "GND", u(32, 32)),
        "R2": r("5k1", "CC2", "GND", u(40, 32)),
        "C1": c("1u", "VBUS", u(48, 32)),
        "J2": Part("Connector_Generic:Conn_01x02", "5 V out", HEADER.format(2), u(60, 28), {"1": "VBUS", "2": "GND"}, text=(3.81, 0)),
    }, flags={"VBUS": u(24, 48), "GND": u(32, 48)}, notes=[(u(9, 13), "R1 and R2 ask the source for 5 V. The board goes in a box, with the plug through its wall.")])

    def draw(d: Design) -> None:
        d.widths = {"VBUS": 0.4}
        assert not d.route(["CC1", "CC2", "VBUS"])
        assert not d.drop("GND", pads=["J1.A12", "J1.B12", "R1.2", "R2.2", "C1.2"])
        d.zone("GND", "B")
    at = (107.2, 107, 90) if wrong else (103.7, 107, 270)
    return _mini(name, scratch, sheet, (100.0, 100.0, 126.0, 114.0), {"J1": at, "R1": (114.4, 104.6, 0), "R2": (114.4, 109.4, 0), "C1": (118.6, 107, 90), "J2": (122.6, 105.7, 0)},
                 {"J1": (106.4, 101.6), "R1": (114.4, 103), "R2": (114.4, 111), "C1": (120.2, 107), "J2": (122.6, 103.2)}, draw)


CASES = {f.__name__: f for f in (m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, m13, m14, m15, c01, c02, c03, c04, c05, c06, c07, c08)}


def _make(f, wrong: bool):
    return lambda name, scratch: f(wrong, name, scratch)


STATES = {f"{key}-{'wrong' if wrong else 'right'}": _make(f, wrong) for key, f in CASES.items() for wrong in (True, False)}
