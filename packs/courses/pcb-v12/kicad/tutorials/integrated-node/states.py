"""The states of «Integrated challenge: battery-powered sensor node with ADC and RS-485».

Four sheets made of the course's own designs: the charger of battery-charger/, the ADC chain of adc-noise/
and the bus end of serial-links/, around the ESP32-S3-WROOM-1 of Telemetry_Node (../node.py). A teaching
design: nobody has built it.
"""
import importlib.util
import re
from pathlib import Path

import kit
import node
import pcbnew
from kit import Child, Design, Part, Sheet, netlist, sheets
from node import c, r, u
from stepkit import NetClass, State

RAILS = frozenset({"GND"})
HERE = Path(__file__).resolve().parent
BOX = (100.0, 100.0, 186.0, 152.0)
HEADER = "Connector_PinHeader_2.54mm:PinHeader_1x{:02d}_P2.54mm_Vertical"


def _tutorial(name: str):
    """The states.py of another tutorial, for its sheets."""
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), HERE.parent / name / "states.py")
    assert spec and spec.loader
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


CHARGER, NOISE, SERIAL, RELEASE = (_tutorial(n) for n in ("battery-charger", "adc-noise", "serial-links", "gerber-release"))


def _numbered(parts: dict[str, Part], hundred: int, only=None) -> dict[str, Part]:
    """R1 of the third sheet is R301: the reference says where to look."""
    out = {}
    for ref, p in parts.items():
        if only is None or ref in only:
            name = ref.rstrip("0123456789")
            out[f"{name}{hundred + int(ref[len(name):])}"] = p
    return out


def _renamed(notes: list, hundred: int) -> list:
    return [(at, re.sub(r"\b(R|C|U|D|F|J|JP)(\d+)\b", lambda m: f"{m[1]}{hundred + int(m[2])}", text)) for at, text in notes]


def _power(ports: bool) -> Sheet:
    s = CHARGER._child(5)
    s.title = "POWER: USB-C, charger, cell, jumper and 3.3 V"
    s.parts = _numbered({k: p for k, p in s.parts.items() if not k.startswith("TP")}, 100)
    s.notes = _renamed(s.notes, 100)
    s.notes = [*s.notes[:-3], (u(6, 62.5), "Below 3.54 V in the cell, 3V3 falls with it (SBVS320D). Runtime: capacity / average current, to that voltage."), *s.notes[-2:]]
    s.ports = {} if not ports else {"LDO_IN": ("output", u(74, 64), "right"), "3V3": ("output", u(74, 68), "right"), "GND": ("passive", u(74, 72), "right")}
    s.flags = {k: v for k, v in s.flags.items() if k != "LDO_IN"} | {"LDO_IN": u(66, 66)}
    return s


def _mcu() -> Sheet:
    nets = {"1": "GND", "2": "3V3", "3": "EN", "4": "CELL_SENSE", "12": "I2C_SDA", "17": "I2C_SCL", "18": "SPI_CS", "20": "SPI_SCK", "21": "SPI_MISO", "23": "BUS_TX", "24": "BUS_RX", "25": "BUS_DE",
            "27": "BOOT", "36": "RXD0", "37": "TXD0", "40": "GND", "41": "GND"}
    return Sheet("MCU: ESP32-S3-WROOM-1 and the local bus", paper="A3", rails=RAILS, parts={
        "U201": Part("RF_Module:ESP32-S3-WROOM-1", "ESP32-S3-WROOM-1", "RF_Module:ESP32-S3-WROOM-1", u(54, 46), nets, text=(10.16, -38.1)),
        "C201": c("22u", "3V3", u(24, 32), node.C8), "C202": c("100n", "3V3", u(31, 32)),
        "R201": r("10k", "3V3", "EN", u(24, 46)), "C203": c("1u", "EN", u(31, 46)),
        "SW201": Part("Switch:SW_Push", "BOOT", "Button_Switch_SMD:SW_SPST_TL3342", u(26, 58), {"1": "BOOT", "2": "GND"}, text=(-2.54, -5.08)),
        "R202": r("100k", "LDO_IN", "CELL_SENSE", u(24, 72)), "R203": r("100k", "CELL_SENSE", "GND", u(32, 72)), "C204": c("100n", "CELL_SENSE", u(40, 72)),
        "J201": Part("Connector_Generic:Conn_01x06", "PROG", HEADER.format(6), u(94, 54), {"1": "3V3", "2": "GND", "3": "TXD0", "4": "RXD0", "5": "EN", "6": "BOOT"}, text=(2.54, 0), stubs={"2": 10.16}),
        "R204": r("2k2", "3V3", "I2C_SDA", u(80, 72)), "R205": r("2k2", "3V3", "I2C_SCL", u(88, 72)),
        "J202": Part("Connector_Generic:Conn_01x04", "I2C, near", "Connector_JST:JST_SH_SM04B-SRSS-TB_1x04-1MP_P1.00mm_Horizontal", u(102, 72), {"1": "GND", "2": "3V3", "3": "I2C_SDA", "4": "I2C_SCL"}, text=(2.54, 0), stubs={"1": 12.7}),
    }, ports={"LDO_IN": ("input", u(14, 18)), "3V3": ("input", u(14, 22)), "GND": ("passive", u(14, 26)),
              **{n: (k, u(110, 18 + 4 * i), "right") for i, (n, k) in enumerate((("SPI_SCK", "output"), ("SPI_MISO", "input"), ("SPI_CS", "output"), ("BUS_TX", "output"), ("BUS_RX", "input"), ("BUS_DE", "output")))}},
        notes=[(u(14, 12), "CELL_SENSE = LDO_IN / 2: the firmware reads the cell and stops before 3V3 falls."), (u(14, 14), "I2C stays on the board or beside it. RS-485 goes out on the cable.")])


def _analog() -> Sheet:
    s = NOISE._sheet(True, False)
    keep = ("J1", "R3", "C4", "U3", "R1", "C1", "U1", "R2", "U2", "C3", "C2", "C5")
    parts = _numbered(s.parts, 300, keep)
    parts["J301"].stubs["3"] = 12.7
    return Sheet("ANALOG: sensor, filter, converter and reference", parts=parts, notes=_renamed(s.notes, 300), rails=RAILS, flags={"VREF": u(28, 54)}, ports={
        "3V3": ("input", u(62, 46)), "GND": ("passive", u(62, 50)), "SPI_SCK": ("input", u(62, 54)), "SPI_MISO": ("output", u(78, 46)), "SPI_CS": ("input", u(78, 50))})


def _comms() -> Sheet:
    s = SERIAL._bus(4, True)
    s.title = "COMMS: RS-485, one end of the cable"
    s.parts = _numbered({k: p for k, p in s.parts.items() if k not in ("R9", "R10")}, 400)
    s.notes = _renamed([n for n in s.notes if not n[1].startswith("R9")], 400)
    s.rails = RAILS
    s.ports |= {"3V3": ("input", u(9, 34)), "GND": ("passive", u(9, 38))}
    return s


OUT = {"LDO_IN": "output", "3V3": "output", "GND": "passive"}
TO_MCU = {"LDO_IN": "input", "3V3": "input", "GND": "passive"}
SPI = {"SPI_SCK": "output", "SPI_MISO": "input", "SPI_CS": "output"}
BUS = {"BUS_TX": "output", "BUS_RX": "input", "BUS_DE": "output"}
TURN = {"output": "input", "input": "output", "passive": "passive"}


def _schematic(name: str, full: int) -> tuple[str, dict[str, str]]:
    """full: how many sheets are drawn, in the order of the steps."""
    root = Sheet("SensorNode_Integrated_V9", rails=RAILS)
    size, tall = (45.72, 22.86), (45.72, 40.64)
    supply = {"3V3": "input", "GND": "passive"}
    root.children = {
        "POWER": Child("POWER.kicad_sch", u(10, 22), size, right=OUT if full >= 3 else {}),
        "MCU": Child("MCU.kicad_sch", u(42, 22), tall, left=TO_MCU if full >= 3 else {}, right=SPI | BUS if full >= 3 else {}),
        "ANALOG": Child("ANALOG.kicad_sch", u(78, 22), (45.72, 30.48), left={k: TURN[v] for k, v in SPI.items()} | supply if full >= 3 else {}),
        "COMMS": Child("COMMS.kicad_sch", u(78, 42), (45.72, 30.48), left={k: TURN[v] for k, v in BUS.items()} | supply if full >= 3 else {}),
    }
    root.notes = [(u(10, 13), "Every net that crosses a sheet has a pin with its name: supply, SPI and bus."), (u(10, 15), "Requirements and limits are written inside each sheet.")]
    if full >= 3:
        root.wires += [[f"POWER.{n}", f"MCU.{n}"] for n in OUT] + [[f"MCU.{n}", f"ANALOG.{n}"] for n in SPI]
        for i, n in enumerate(BUS):
            root.wires += [[f"MCU.{n}", u(64 + 2 * i, 30 + 2 * i), u(64 + 2 * i, 44 + 2 * i), f"COMMS.{n}"]]
        for sheet, y in (("ANALOG", 30), ("COMMS", 50)):
            root.wires += [[f"{sheet}.3V3", u(75, y)], [f"{sheet}.GND", u(75, y + 2)]]
            root.labels += [("3V3", u(75, y), "left"), ("GND", u(75, y + 2), "down")]
        root.labels += [("3V3", u(34, 26), "right")]
    made = {"POWER": _power(full >= 3) if full >= 1 else Sheet("POWER"), "MCU": _mcu() if full >= 3 else Sheet("MCU"), "ANALOG": _analog() if full >= 3 else Sheet("ANALOG"), "COMMS": _comms() if full >= 3 else Sheet("COMMS")}
    return sheets(name, root, made)


def _moved(places: dict, hundred: int, dx: float, dy: float, skip=()) -> dict:
    out = {}
    for ref, (x, y, *turn) in places.items():
        if not ref.startswith("TP") and ref not in skip:
            name = ref.rstrip("0123456789")
            out[f"{name}{hundred + int(ref[len(name):])}"] = (round(x + dx, 3), round(y + dy, 3), *turn)
    return out


PLACE = {
    **_moved(CHARGER.PLACE, 100, 0, 0, ("J3",)), **_moved(NOISE.GOOD, 300, 0, 30, ("J2", "J3", "J4", "Q1", "R5", "R6", "D1", "C6")), **_moved(SERIAL.PLACE, 400, 34, 14, ("J1", "J2", "J3", "R1", "R2", "R3", "R4", "R5", "U1", "C1", "R9", "R10")),
    "U201": (171, 113, 0), "C201": (157.4, 116.4, 90), "C202": (159.6, 112, 90), "R201": (159.4, 116.4, 90), "C203": (157.4, 120.6, 90), "SW201": (165, 131, 0), "J201": (183.2, 109, 0),
    "R202": (149, 121, 0), "R203": (149, 123, 0), "C204": (153, 122, 90), "R204": (174.4, 130.4, 0), "R205": (174.4, 133, 0), "J202": (181.9, 134, 90),
}
REFS = {
    **_moved(CHARGER.REFS, 100, 0, 0, ("J3",)), **_moved(NOISE.REFS, 300, 0, 30, ("J2", "J3", "J4", "Q1", "R5", "R6", "D1", "C6")), **_moved(SERIAL.REFS, 400, 34, 14, ("J1", "J2", "J3", "R1", "R2", "R3", "R4", "R5", "U1", "C1", "R9", "R10")),
    "U201": (171, 128.4), "C201": (155.6, 116.4), "C202": (159.6, 109.8), "R201": (159.4, 118.8), "C203": (155.6, 120.6), "SW201": (165, 127.6), "J201": (183.2, 106.4),
    "R202": (149, 119.4), "R203": (149, 124.6), "C204": (153, 119.8), "R204": (174.4, 128.9), "R205": (174.4, 134.6), "J202": (176.6, 137),
}
# The cell's connector stays out of the antenna's free zone.
PLACE |= {"F101": (135.6, 104.6, 0), "J102": (141.6, 104.5, 0), "J202": (181.9, 131.6, 90)}
PLACE["R406"], REFS["R406"] = (151.6, 147.4, 90), (149.6, 149.6)
REFS |= {"C101": (119.6, 103), "D102": (114.6, 102.3), "R103": (120.6, 113), "D101": (127.2, 110), "R104": (127.2, 114.8), "JP101": (134.6, 106.8), "C103": (135.6, 113), "C104": (143, 113), "J102": (144.6, 108.6), "F101": (135.6, 102.8),
         "J301": (102.6, 137.8), "C303": (133.2, 139.4), "C305": (122.6, 137.8), "C204": (153, 124.6), "U201": (178, 127.8), "J202": (177.4, 134.8), "R406": (149.2, 147.4), "C301": (130.6, 146.3),
         "C202": (157.4, 112), "C201": (155, 116.4), "C203": (155.2, 120.6), "R201": (159.8, 118.8), "U102": (139.4, 113.6)}
CLASSES = [NetClass("POWER", 0.6, 0.2), NetClass("RS485", 0.4, 0.2), NetClass("ANALOG", 0.25, 0.2), NetClass("I2C", 0.25, 0.2)]
ASSIGN = {**{f"*{n}": "POWER" for n in ("VBUS", "USB5V", "CHG_OUT", "BATT_PROT", "CELL", "LDO_IN", "3V3")}, "*RS485_*": "RS485", "*I2C_*": "I2C",
          **{f"*{n}": "ANALOG" for n in ("SENSOR_RAW", "ANTI_ALIAS", "ADC_FILTERED", "BUFFER", "VREF")}}


def _state(name, scratch, *, full=3, board="", rules=True, finish=None) -> State:
    main, others = _schematic(name, full)
    s = State(sch=main, sheets=others)
    if full >= 3 and rules:
        s.classes, s.assign, s.minimum = CLASSES, ASSIGN, node.MINIMUM
    if not board:
        return s
    s.stackup = kit.stackup()
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS, layers=4)
    for text, at in (("SensorNode_Integrated_V9", (118, 127)), ("Rev A", (118, 129.4)), ("CHARGE", (131.2, 102)), ("RUN", (131.2, 112)), ("+", (138.9, 107.6)), ("SENSOR", (107.4, 137.8)), ("A", (184.4, 146.4)), ("B", (184.4, 142.9)), ("REF", (184.5, 139.4)), ("I2C", (183, 126.4))):
        d.text(text, at, 0.9)
    for fp in d.fps.values():
        fp.Reference().SetTextSize(pcbnew.VECTOR2I_MM(0.8, 0.8))
        fp.Reference().SetTextThickness(pcbnew.FromMM(0.12))
    if board == "done":
        _route(d)
    s.board = d.done()
    s.finish = finish
    return s


def _route(d: Design) -> None:
    # The converter's chain, as in adc-noise/: straight, on top, over GND.
    d.track(["J301.2", "R303.1"], "SENSOR_RAW")
    d.track(["R303.2", "C304.1", "U303.3"], "ANTI_ALIAS")
    d.track(["U303.1", (121, 141.05), (121, 142.95), "U303.4", "R301.1"], "BUFFER")
    d.track(["R301.2", "C301.1", "U301.2"], "ADC_FILTERED")
    d.track(["U301.1", (132, 141.68), (131.7, 141.375), "C303.1"], "VREF", 0.3)
    d.track(["C303.1", (130.1, 141.375), "U302.1"], "VREF", 0.3)
    d.track(["R302.2", (129.2, 138.75), "U302.1"], "VREF", 0.3)
    # The bus end, as in serial-links/: transceiver, 120 ohm, protector, connector.
    a, b = 145.575, 143.925
    d.track(["U402.6", (159.6, 145.385), (159.79, a), "R407.1", (170.6, a), "D401.2"], "RS485_A", 0.4)
    d.track(["U402.7", (159.6, 144.115), (159.79, b), "R407.2", (170.6, b), "D401.1"], "RS485_B", 0.4)
    d.track(["D401.2", (177.6, 145.7), "J404.1"], "RS485_A", 0.4)
    d.track(["D401.1", (177.4, 143.8), "J404.2"], "RS485_B", 0.4)
    d.widths = dict.fromkeys(("VBUS", "USB5V", "CHG_OUT", "BATT_PROT", "CELL", "LDO_IN"), 0.6) | {"3V3": 0.4}
    power = ("CELL", "BATT_PROT", "CHG_OUT", "VBUS", "USB5V", "LDO_IN")
    left = d.route(list(power))
    assert not left, left
    lost = [p for p in d.drop("GND") + d.drop("3V3")]
    assert not lost, lost
    avoid = lambda x, y, _l: (104 < x < 134 and 140 < y < 146) or (161 < x < 182 and 143 < y < 146.5) or (175.8 < x < 177.2 and 125.8 < y < 126.4)
    # The driver's enable has the narrowest way out: it goes before the short ones close it.
    d.clear += 0.01  # what is lost where a track leaves the grid to reach a pad
    left = d.route(["BUS_DE"], avoid=avoid) + d.route(skip=["GND", "3V3", "BUS_DE", *power], avoid=avoid)
    assert not left, left
    for net, layer in (("GND", "1"), ("3V3", "2"), ("GND", "F"), ("GND", "B")):
        d.zone(net, layer)
    x0, y0, x1, y1 = BOX
    d.stitch("GND", [(x, y) for x in range(102, 185, 9) for y in (y0 + 1.5, 118, 125, 132, y1 - 1.5)], 2)


def _release(folder: Path, name: str) -> None:
    RELEASE.release(folder, name, "SensorNode_Integrated_V9")


STATES = {
    "c0-sheets": lambda n, s: _state(n, s, full=0),
    "c1-power": lambda n, s: _state(n, s, full=1),
    "c2-schematic": lambda n, s: _state(n, s),
    "c3-placed": lambda n, s: _state(n, s, board="placed"),
    "c4-routed": lambda n, s: _state(n, s, board="done"),
    "c5-release": lambda n, s: _state(n, s, board="done", finish=_release),
}
