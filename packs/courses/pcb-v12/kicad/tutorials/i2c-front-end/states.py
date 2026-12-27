"""The states of «I²C pull-ups, connector ESD and bus routing»: a small sensor board with an outside connector.

J1 leaves the enclosure, D1 protects it, R1 and R2 are the bus's only pull-ups, U1 is the sensor and J2
goes to the microcontroller's board, which also supplies 3.3 V. A teaching design: nobody has built it.
"""
import pcbnew
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

R = "Resistor_SMD:R_0603_1608Metric"
BOX = (100.0, 100.0, 136.0, 124.0)
PLACE = {"J1": (103.9, 112, 270), "D1": (110.2, 113, 0), "R1": (116.5, 109.6, 270), "R2": (116.5, 116.4, 90), "U1": (123.5, 113, 0), "C1": (127.4, 113.9, 270),
         "J2": (132.4, 108.2, 0), "TP1": (120, 108.6, 0), "TP2": (120, 117.4, 0), "TP3": (125, 118.6, 0)}
REFS = {"J1": (103.5, 107.2), "D1": (110.2, 110.4), "R1": (114.4, 109.6), "R2": (114.4, 116.4), "U1": (123.5, 110.9), "C1": (127.4, 111.8), "J2": (132.4, 105.6),
        "TP1": (120, 106.6), "TP2": (120, 119.4), "TP3": (125, 120.6)}


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet(pulls: bool, esd: bool, points: bool) -> Sheet:
    bus = {"1": "GND", "2": "3V3", "3": "I2C_SDA", "4": "I2C_SCL"}
    parts = {
        "J1": Part("Connector_Generic:Conn_01x04", "I2C outside", "Connector_JST:JST_SH_SM04B-SRSS-TB_1x04-1MP_P1.00mm_Horizontal", u(14, 30), bus, 180, text=(-3.81, -8.89), stubs={"1": 10.16}),
        "U1": Part("Sensor_Humidity:SHT31-DIS", "SHT31-DIS", "Sensor_Humidity:Sensirion_DFN-8-1EP_2.5x2.5mm_P0.5mm_EP1.1x1.7mm", u(38, 46),
                   {"1": "I2C_SDA", "4": "I2C_SCL", "2": "GND", "3": "NC", "5": "3V3", "6": "3V3", "7": "GND", "8": "GND", "9": "GND"}, text=(3.81, -10.16), stubs={"6": 12.7}),
        "C1": Part("Device:C", "100n", "Capacitor_SMD:C_0603_1608Metric", u(53, 46), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        "J2": Part("Connector_Generic:Conn_01x04", "To the MCU", "Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical", u(56, 30), bus, text=(2.54, 0), stubs={"1": 5.08, "2": 15.24}),
    }
    notes = [(u(9, 15), "Bus: 400 kHz, 3.3 V, up to 100 pF with its cable (an assumption: add up your own).")]
    if pulls:
        parts["R1"] = Part("Device:R", "2k2", R, u(15, 46), {"1": "3V3", "2": "I2C_SDA"}, text=(2.54, 0))
        parts["R2"] = Part("Device:R", "2k2", R, u(22, 46), {"1": "3V3", "2": "I2C_SCL"}, text=(2.54, 0))
        notes.append((u(9, 17), "R1 and R2 are the only pull-ups of the bus: the module at J2 must not add its own."))
    if esd:
        parts["D1"] = Part("Power_Protection:USBLC6-2SC6", "USBLC6-2SC6", "Package_TO_SOT_SMD:SOT-23-6", u(31, 30),
                           {"1": "I2C_SDA", "6": "I2C_SDA", "2": "GND", "5": "3V3", "3": "I2C_SCL", "4": "I2C_SCL"}, text=(5.08, -8.89))
        notes.append((u(9, 19), "D1 goes first after J1. Its pins 1-6 and 3-4 are the same line: the track passes through it."))
    if points:
        for i, (ref, net) in enumerate((("TP1", "I2C_SDA"), ("TP2", "I2C_SCL"), ("TP3", "GND"))):
            parts[ref] = Part("Connector:TestPoint", net, "TestPoint:TestPoint_Pad_D1.5mm", u(63, 40 + 6 * i), {"1": net}, text=(2.54, -2.54), bom=False)
    return Sheet("I2C front end: pull-ups, ESD and an outside connector", parts=parts, flags={"3V3": u(66, 27), "GND": u(66, 32)}, notes=notes)


def _state(name, scratch, *, pulls=True, esd=True, points=False, board=True, bus=True, plane=True, all_=True):
    main, others = sheets(name, _sheet(pulls, esd, points))
    s = State(sch=main, sheets=others, classes=[NetClass("Sensor", 0.25, 0.25)], assign={"/I2C_*": "Sensor"})
    if not board:
        return s
    parts = netlist(name, main, others)
    d = Design(name, parts, BOX, PLACE, scratch=scratch, refs=REFS)
    d.widths = {"3V3": 0.4, "+3V3": 0.4}
    # Too small for two thermal spokes: this pin joins the copper whole.
    d.pad("U1.2").SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
    if bus:
        for net, i, a, b in (("I2C_SDA", 3, 1, 6), ("I2C_SCL", 4, 3, 4)):
            d.track([f"J1.{i}", (107.2, d.at(f"J1.{i}")[1]), (107.8, d.at(f"D1.{a}")[1]), f"D1.{a}", f"D1.{b}"], net)
        d.track(["D1.6", (122.0, 112.05), "U1.1"], "I2C_SDA")
        d.track(["D1.4", (122.0, 113.95), "U1.4"], "I2C_SCL")
        d.track(["R1.2", (116.5, 112.05)], "I2C_SDA")
        d.track(["R2.2", (116.5, 113.95)], "I2C_SCL")
        if points:
            d.track(["TP1.1", (120, 112.05)], "I2C_SDA")
            d.track(["TP2.1", (120, 113.95)], "I2C_SCL")
    if all_:
        # 3.3 V goes round the edge, and under SDA twice: two short hops leave the plane whole along the bus.
        d.track(["J1.2", (107.2, 111.5), (107.2, 104.8), (129.9, 104.8), (129.9, 110.74), "J2.2", (134.6, 110.74), (134.6, 121.6), (116.5, 121.6), "R2.1"], "3V3")
        d.track([(116.5, 104.8), "R1.1"], "3V3")
        d.track(["D1.5", (112.9, 113), ("V", "B"), (112.9, 110.4), ("V", "F"), (112.9, 104.8)], "3V3")
        d.track(["C1.1", (128.9, 113.125), ("V", "B"), (128.9, 110.2), ("V", "F"), (128.9, 104.8)], "3V3")
        d.track(["U1.5", "U1.6", (126.4, 113.25), "C1.1"], "3V3", 0.2)
        for pin, y in (("2", 112.75), ("7", 112.75)):
            d.track([f"U1.{pin}", (123.5, y)], "GND", 0.2)
        d.track(["U1.7", "U1.8"], "GND", 0.2)
        d.via((123.5, 113.0), "GND")
    if bus:
        d.track([(121.0, 112.05), (121.6, 111.45), (130.1, 111.45), (131.7, 113.05), "J2.3"], "I2C_SDA")
        d.track([(121.0, 113.95), (123.05, 116.0), (132.0, 116.0), "J2.4"], "I2C_SCL")
    if all_:
        d.track(["D1.2", (110.1, 113.0)], "GND")
        d.via((110.1, 113.0), "GND")
        assert not d.drop("GND", pads=["J1.1", "C1.2", *(["TP3.1"] if points else [])])
    if plane:
        d.zone("GND", "B")
        if points:
            d.zone("GND", "F")
            d.stitch("GND", [(102, 102), (134, 102), (102, 122), (130, 120), (114, 119), (122, 120), (114.6, 107), (122.8, 107), (126.4, 107.5)], 1.5)
    s.board = d.done()
    return s


STATES = {
    "i0-labels": lambda n, s: _state(n, s, pulls=False, esd=False, board=False),
    "i1-pull-ups": lambda n, s: _state(n, s, esd=False, board=False),
    "i2-esd": lambda n, s: _state(n, s, board=False),
    "i3-placed": lambda n, s: _state(n, s, bus=False, plane=False, all_=False),
    "i4-routed": lambda n, s: _state(n, s),
    "i5-release": lambda n, s: _state(n, s, points=True),
}
