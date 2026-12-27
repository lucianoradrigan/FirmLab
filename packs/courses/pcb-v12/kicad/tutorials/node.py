"""Telemetry_Node: the four-layer sensor node several tutorials share (schematic, stackup, planes, release).

Three sheets, as the handbook asks: Power (connector, reverse-polarity diode, 3.3 V regulator), MCU
(ESP32-S3-WROOM-1 with its reset, boot button, programming header and a divider that reads VIN) and
Sensors_IO (SHT31 and an external I2C connector). A teaching design: nobody has built it.
"""
from __future__ import annotations

import pcbnew
from kit import Child, Design, Part, Sheet, netlist, sheets

R = "Resistor_SMD:R_0603_1608Metric"
C = "Capacitor_SMD:C_0603_1608Metric"
C8 = "Capacitor_SMD:C_0805_2012Metric"
RAILS = frozenset({"GND"})


def u(x: float, y: float) -> tuple[float, float]:
    """Places in tenths of an inch: every pin falls on KiCad's grid."""
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def r(value: str, a: str, b: str, at, rot: float = 0) -> Part:
    return Part("Device:R", value, R, at, {"1": a, "2": b}, rot, text=(2.54, 0))


def c(value: str, a: str, at, fp: str = C) -> Part:
    return Part("Device:C", value, fp, at, {"1": a, "2": "GND"}, text=(2.54, 0))


def power(ports: bool) -> Sheet:
    s = Sheet("Power: 5 V in, 3.3 V out", rails=RAILS, parts={
        "J1": Part("Connector_Generic:Conn_01x02", "5 V in", "Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical", u(20, 30), {"1": "GND", "2": "VIN_RAW"}, 180, text=(-3.81, -6.35)),
        "D1": Part("Device:D_Schottky", "SS14", "Diode_SMD:D_SMA", u(29.5, 29), {"2": "VIN_RAW", "1": "VIN"}, 180, text=(-2.54, -3.81)),
        "C1": c("1u", "VIN", u(40, 33.5)),
        "U1": Part("Regulator_Linear:AP2112K-3.3", "AP2112K-3.3", "Package_TO_SOT_SMD:SOT-23-5", u(51, 30), {"1": "VIN", "3": "VIN", "2": "GND", "4": "NC", "5": "3V3"}, text=(-5.08, -7.62)),
        "C2": c("10u", "3V3", u(61, 33.5), C8),
    }, wires=[["J1.2", "D1.2"], ["D1.1", "U1.1"], ["U1.5", u(68 if ports else 64, 29)]],
        flags={"VIN": u(34, 26), "GND": u(26, 34)}, labels=[("VIN_RAW", u(23, 29), "right"), ("VIN", u(34, 29), "right"), ("3V3", u(58 if ports else 64, 29), "right")],
        notes=[(u(16, 18), "D1 blocks a reversed supply. U1 gives 3.3 V, 600 mA at most (AP2112K data sheet)."), (u(16, 20), "C1 and C2: 1 uF or more, as close to U1 as they fit.")])
    if ports:
        s.ports = {"VIN": ("output", u(68, 25), "right"), "3V3": ("output", u(68, 29), "right"), "GND": ("passive", u(68, 33), "right")}
    return s


def mcu() -> Sheet:
    nets = {"1": "GND", "2": "3V3", "3": "EN", "4": "VIN_SENSE", "12": "I2C_SDA", "17": "I2C_SCL", "27": "BOOT", "36": "RXD0", "37": "TXD0", "40": "GND", "41": "GND"}
    return Sheet("MCU: ESP32-S3-WROOM-1", paper="A3", rails=RAILS, parts={
        "U2": Part("RF_Module:ESP32-S3-WROOM-1", "ESP32-S3-WROOM-1", "RF_Module:ESP32-S3-WROOM-1", u(54, 46), nets, text=(10.16, -38.1)),
        "C3": c("22u", "3V3", u(24, 32), C8),
        "C4": c("100n", "3V3", u(31, 32)),
        "R1": r("10k", "3V3", "EN", u(24, 46)),
        "C5": c("1u", "EN", u(31, 46)),
        "SW1": Part("Switch:SW_Push", "BOOT", "Button_Switch_SMD:SW_SPST_TL3342", u(26, 58), {"1": "BOOT", "2": "GND"}, text=(-2.54, -5.08)),
        "R2": r("100k", "VIN", "VIN_SENSE", u(80, 32)),
        "R3": r("100k", "VIN_SENSE", "GND", u(80, 38)),
        "C6": c("100n", "VIN_SENSE", u(88, 38)),
        "J2": Part("Connector_Generic:Conn_01x06", "PROG", "Connector_PinHeader_2.54mm:PinHeader_1x06_P2.54mm_Vertical", u(86, 54),
                   {"1": "3V3", "2": "GND", "3": "TXD0", "4": "RXD0", "5": "EN", "6": "BOOT"}, text=(2.54, 0), stubs={"2": 10.16}),
    }, ports={"VIN": ("input", u(16, 18)), "3V3": ("input", u(16, 22)), "GND": ("passive", u(16, 26)), "I2C_SDA": ("bidirectional", u(90, 18), "right"), "I2C_SCL": ("output", u(90, 22), "right")}, wires=[["R2.2", "R3.1"]], labels=[("VIN_SENSE", u(80, 35), "right")], notes=[
        (u(16, 12), "EN: 10k and 1 uF, as Espressif's hardware guide asks. BOOT held low at reset enters download mode."),
        (u(16, 14), "VIN_SENSE = VIN / 2, on GPIO4 (ADC1). Unused pins carry a no-connect mark."),
    ])


def sensors() -> Sheet:
    return Sheet("Sensors_IO: SHT31 and external I2C", rails=RAILS, parts={
        "U3": Part("Sensor_Humidity:SHT31-DIS", "SHT31-DIS", "Sensor_Humidity:Sensirion_DFN-8-1EP_2.5x2.5mm_P0.5mm_EP1.1x1.7mm", u(34, 36),
                   {"1": "I2C_SDA", "4": "I2C_SCL", "2": "GND", "3": "NC", "5": "3V3", "6": "3V3", "7": "GND", "8": "GND", "9": "GND"}, text=(3.81, -10.16), stubs={"6": 12.7}),
        "C7": c("100n", "3V3", u(18, 36)),
        "R4": r("2k2", "3V3", "I2C_SDA", u(54, 32)),
        "R5": r("2k2", "3V3", "I2C_SCL", u(62, 32)),
        "J3": Part("Connector_Generic:Conn_01x04", "I2C ext", "Connector_JST:JST_SH_SM04B-SRSS-TB_1x04-1MP_P1.00mm_Horizontal", u(76, 36),
                   {"1": "GND", "2": "3V3", "3": "I2C_SDA", "4": "I2C_SCL"}, text=(2.54, 0), stubs={"1": 12.7}),
    }, ports={"3V3": ("input", u(14, 22)), "GND": ("passive", u(14, 26)), "I2C_SDA": ("bidirectional", u(38, 22)), "I2C_SCL": ("input", u(38, 26))}, notes=[
        (u(12, 14), "U3 answers at 0x44 (ADDR to GND). One pull-up per line for the whole bus."),
        (u(12, 16), "J3 follows the Qwiic order: GND, 3V3, SDA, SCL."),
    ])


SIZE = (40.64, 35.56)
OUT = {"VIN": "output", "3V3": "output", "GND": "passive"}


def root(boxes: bool = True, pins: tuple[str, ...] = ("Power", "MCU", "Sensors_IO")) -> Sheet:
    """The parent sheet, with the pins of the sheets that are already synchronized."""
    s = Sheet("Telemetry_Node")
    s.rails = RAILS
    if not boxes:
        return s
    s.children = {
        "Power": Child("Power.kicad_sch", u(16, 24), SIZE, right=OUT if "Power" in pins else {}),
        "MCU": Child("MCU.kicad_sch", u(46, 24), SIZE, left={"VIN": "input", "3V3": "input", "GND": "passive"} if "MCU" in pins else {},
                     right={"I2C_SDA": "bidirectional", "I2C_SCL": "output"} if "MCU" in pins else {}),
        "Sensors_IO": Child("Sensors_IO.kicad_sch", u(76, 24), SIZE,
                            left={"I2C_SDA": "bidirectional", "I2C_SCL": "input", "3V3": "input", "GND": "passive"} if "Sensors_IO" in pins else {}),
    }
    if "MCU" in pins:
        s.wires += [["Power.VIN", "MCU.VIN"], ["Power.3V3", "MCU.3V3"], ["Power.GND", "MCU.GND"]]
    if "Sensors_IO" in pins:
        s.wires += [["MCU.I2C_SDA", "Sensors_IO.I2C_SDA"], ["MCU.I2C_SCL", "Sensors_IO.I2C_SCL"], ["Sensors_IO.3V3", u(72, 30)], ["Sensors_IO.GND", u(72, 32)]]
        s.labels += [("3V3", u(72, 30), "left"), ("GND", u(72, 32), "down"), ("3V3", u(36, 28), "right")]
    return s


EMPTY = {"Power": Sheet("Power"), "MCU": Sheet("MCU"), "Sensors_IO": Sheet("Sensors_IO")}


# ---------------------------------------------------------------------------- board
BOX = (100.0, 100.0, 162.0, 145.0)
PLACE = {
    "J1": (104.5, 113.5, 90), "D1": (111.5, 109.5, 180), "C1": (108.6, 117.5, 90), "U1": (112.6, 117.5, 0), "C2": (116.8, 117.5, 90),
    "U2": (131, 113, 0), "C3": (117.4, 108.8, 90), "C4": (119.6, 108.4, 90), "R1": (119.4, 112.2, 90), "C5": (117.4, 112.9, 90),
    "R2": (105.4, 124.5, 0), "R3": (110.2, 124.5, 0), "C6": (114.6, 124.0, 90), "SW1": (149, 124.5, 0), "J2": (157.5, 109.0, 0),
    "U3": (149, 138.55, 0), "C7": (152.6, 138.55, 90), "R4": (118, 133.5, 90), "R5": (121, 133.5, 90), "J3": (112, 140.9, 0),
}
REFS = {"J1": (108.6, 113.0), "D1": (111.5, 112.2), "C1": (106.9, 117.5), "U1": (112.6, 115.2), "C2": (118.6, 118.4), "U2": (131, 128.2), "C3": (115.6, 112.3),
        "C4": (119.6, 106.2), "R1": (119.4, 114.6), "C5": (117.4, 115.2), "R2": (105.4, 122.9), "R3": (110.2, 122.9), "C6": (116.4, 124.0), "SW1": (149, 120.8),
        "J2": (157.5, 106.4), "U3": (146.2, 138.5), "C7": (154.4, 138.5), "R4": (118, 131), "R5": (121, 131), "J3": (112, 136.6)}


#: What a fabricator of four-layer boards offers: the module's own thermal vias are 0.2 mm.
MINIMUM = {"min_clearance": 0.127, "min_track_width": 0.127, "min_via_diameter": 0.45, "min_through_hole_diameter": 0.2, "min_copper_edge_clearance": 0.3}


#: What to buy: only a release needs it.
MPN = {"U1": "AP2112K-3.3TRG1", "U2": "ESP32-S3-WROOM-1-N8", "U3": "SHT31-DIS-B2.5KS", "D1": "SS14", "J1": "B2B-PH-K-S", "J3": "SM04B-SRSS-TB"}


def comps(project: str, *, rev: str = "1", mpn: bool = False) -> tuple[str, dict[str, str], dict]:
    """The finished schematic, and what KiCad reads in it."""
    children = {"Power": power(True), "MCU": mcu(), "Sensors_IO": sensors()}
    if mpn:
        for s in children.values():
            for ref, p in s.parts.items():
                p.fields["MPN"] = MPN.get(ref, "")
    main, others = sheets(project, root(), children, rev=rev)
    return main, others, netlist(project, main, others)


def board(project: str, scratch, parts: dict, *, layers: int = 4, outline: bool = True) -> Design:
    """The parts in their places, with nothing routed."""
    d = Design(project, parts, BOX, PLACE, layers=layers, scratch=scratch, refs=REFS, outline=outline)
    # The sensor's ADDR pin is too small for two thermal spokes: it joins the copper whole.
    d.pad("U3.2").SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
    d.widths = {"3V3": 0.4, "VIN": 0.5, "VIN_RAW": 0.8}
    return d


def route(d: Design, *, bus: bool = True) -> None:
    """Signals on top; each GND and 3V3 pad goes down to its plane by a via beside it."""
    assert not (d.route(["I2C_SDA", "I2C_SCL"]) if bus else [])
    d.track(["U3.2", (149.0, 138.3)], w=0.2)
    assert not [p for p in d.drop("GND") + d.drop("3V3") if p != "U3.2"]
    left = d.route(skip=["GND", "3V3", *([] if bus else ["I2C_SDA", "I2C_SCL"])])
    assert not left, left


def stitch(d: Design) -> None:
    """GND vias beside each via of the bus, around J3 and along the edges."""
    beside = [(t.GetPosition().x / 1e6, t.GetPosition().y / 1e6) for t in d.b.GetTracks() if t.GetClass() == "PCB_VIA" and t.GetNetname().endswith(("I2C_SDA", "I2C_SCL"))]
    x0, y0, x1, y1 = BOX
    edges = [(x, y1 - 1.2) for x in range(120, 162, 8)] + [(x, y) for x in (x0 + 1.2, x1 - 1.2) for y in range(110, 144, 8)]
    assert d.stitch("GND", beside) == len(beside)
    d.stitch("GND", [(107.2, 136.6), (117.2, 142.6), (107.2, 142.6), *edges], 1.5)


def planes(d: Design) -> None:
    for net, layer in (("GND", "1"), ("3V3", "2"), ("GND", "F"), ("GND", "B")):
        d.zone(net, layer)
