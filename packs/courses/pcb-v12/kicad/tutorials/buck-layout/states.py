"""The states of «Compare two buck-converter layouts»: 24 V to 12 V with an LMR33630ADDA, laid out badly and well.

The values are those of Texas Instruments' data sheet (SNVSAN3F, table 9-2, 400 kHz, 12 V and 3 A) and Rev B
follows its section 10: input capacitors at pins 1 and 2, a small switch node, a ground plane under everything,
an array of 10-mil vias in the thermal pad. A teaching design: nobody has built it nor powered it.
"""
import pcbnew
from kit import Design, Part, Sheet, netlist, sheets, stackup
from stepkit import NetClass, State

BOX = (100.0, 98.0, 150.0, 128.0)
C12 = "Capacitor_SMD:C_1210_3225Metric"
C6 = "Capacitor_SMD:C_0603_1608Metric"
C8 = "Capacitor_SMD:C_0805_2012Metric"
R6 = "Resistor_SMD:R_0603_1608Metric"
TERM = "TerminalBlock_Phoenix:TerminalBlock_Phoenix_PT-1,5-2-3.5-H_1x02_P3.50mm_Horizontal"
#: 2 oz outside and 1 oz inside, as section 10.1.1 asks.
COPPER = (("F.Cu", 0.07), ("prepreg", 0.18, 4.0), ("In1.Cu", 0.035), ("core", 1.04, 4.4), ("In2.Cu", 0.035), ("prepreg", 0.18, 4.0), ("B.Cu", 0.07))

COMMON = {"J1": (105.5, 111, 270), "U1": (120, 114, 0), "J2": (144.5, 114.5, 90), "C3": (125.2, 112.73, 90), "C4": (126, 115, 0),
          "C5": (133.8, 104.2, 270), "C6": (137.4, 104.2, 270), "C7": (141, 104.2, 270), "C8": (144.6, 104.2, 270)}
GOOD = COMMON | {"C1": (112.2, 112.73, 90), "C2": (115, 112.73, 90), "L1": (126.4, 105, 0), "R2": (126, 116.9, 0), "R1": (126, 118.5, 180)}
BAD = COMMON | {"C1": (107, 123, 90), "C2": (111.4, 123, 90), "L1": (134.2, 118.6, 0), "R2": (125.4, 120.6, 0), "R1": (125.4, 122.6, 180)}
REFS = {"J1": (108.3, 107.2), "U1": (120, 118.4), "J2": (141.6, 118.3), "C3": (127.4, 112.7), "C4": (128.9, 115), "C5": (133.8, 107.4), "C6": (137.4, 107.4), "C7": (141, 107.4), "C8": (144.6, 107.4),
        "C1": (112.2, 109.3), "C2": (115, 110.4), "L1": (126.4, 105), "R2": (128.9, 116.9), "R1": (124.2, 120.2)}
REFS_A = REFS | {"C4": (125.6, 116.6), "C1": (107, 119.6), "C2": (111.4, 120.6), "L1": (134.2, 118.6), "R2": (122.6, 120.6), "R1": (122.6, 122.6)}
VIAS = [(120 + x, 114 + y) for y in (-2.95, -2.07, 2.07, 2.95) for x in (-1.05, -0.35, 0.35, 1.05)]


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet() -> Sheet:
    bulk = {f"C{i}": Part("Device:C", "22u 25V", C12, u(60 + 6 * (i - 5), 44), {"1": "VOUT", "2": "GND"}, text=(2.54, 0)) for i in (5, 6, 7, 8)}
    return Sheet("24 V to 12 V, 400 kHz: two layouts of one circuit", parts={
        "J1": Part("Connector_Generic:Conn_01x02", "24 V in", TERM, u(16, 25), {"1": "GND", "2": "VIN"}, 180, text=(-3.81, -5.08), stubs={"1": 7.62}),
        "C1": Part("Device:C", "10u 50V", C12, u(12, 44), {"1": "VIN", "2": "GND"}, text=(2.54, 0)),
        "C2": Part("Device:C", "220n 50V", C8, u(19, 44), {"1": "VIN", "2": "GND"}, text=(2.54, 0)),
        "U1": Part("Regulator_Switching:LMR33630ADDA", "LMR33630ADDA", "Package_SO:SOIC-8-1EP_3.9x4.9mm_P1.27mm_EP2.95x4.9mm_Mask2.71x3.4mm", u(36, 26),
                   {"1": "GND", "9": "GND", "2": "VIN", "3": "VIN", "4": "NC", "5": "FB", "6": "VCC", "7": "BOOT", "8": "SW"}, text=(2.54, -10.16)),
        "C3": Part("Device:C", "100n", C6, u(47, 25), {"1": "BOOT", "2": "SW"}, text=(2.54, 0)),
        "C4": Part("Device:C", "1u 16V", C6, u(27, 44), {"1": "VCC", "2": "GND"}, text=(2.54, 0)),
        "L1": Part("Device:L", "15u", "Inductor_SMD:L_Coilcraft_XAL1010-XXX", u(54, 25), {"1": "SW", "2": "VOUT"}, text=(2.54, 0)),
        "R1": Part("Device:R", "100k", R6, u(61, 25), {"1": "VOUT", "2": "FB"}, text=(2.54, 0)),
        "R2": Part("Device:R", "9k09", R6, u(68, 25), {"1": "FB", "2": "GND"}, text=(2.54, 0)),
        "J2": Part("Connector_Generic:Conn_01x02", "12 V out", TERM, u(80, 24), {"1": "GND", "2": "VOUT"}, text=(2.54, 0), stubs={"1": 7.62}),
        **bulk,
    }, flags={"VIN": u(36, 43), "GND": u(43, 43)}, rails=frozenset({"GND"}), notes=[
        (u(9, 13), "LMR33630ADDA, SNVSAN3F table 9-2: 12 V and 3 A at 400 kHz. FB is 1 V, so 1 V x (1 + 100k / 9.09k) = 12 V."),
        (u(9, 15), "One GND: no split. Pin 1 carries the switching current; pin 9 is the quiet ground and the heat path."),
        (u(9, 35), "VIN and SW are the noisy nets, FB is the quiet one. Never lay FB beside SW."),
    ])


def _state(name, scratch, *, rev="", power=False, ground=False, feedback=False) -> State:
    main, others = sheets(name, _sheet())
    s = State(sch=main, sheets=others, classes=[
        NetClass("Input", 1.5, 0.2, color="rgb(194, 24, 24)"), NetClass("Switch", 1.5, 0.2, color="rgb(226, 120, 0)"),
        NetClass("Output", 1.5, 0.2, color="rgb(28, 84, 178)"), NetClass("Quiet", 0.25, 0.2, color="rgb(20, 130, 70)")],
        assign={"/VIN": "Input", "/SW": "Switch", "/VOUT": "Output", "/FB": "Quiet"},
        minimum={"min_through_hole_diameter": 0.25}, stackup=stackup(COPPER))
    if not rev:
        return s
    a = rev == "A"
    d = Design(name, netlist(name, main, others), BOX, BAD if a else GOOD, layers=4, scratch=scratch, refs=REFS_A if a else REFS)
    d.text(f"Rev {rev}", (106, 100.6), 1.2)
    d.text("24 V", (103.6, 105), 1.0)
    d.text("12 V", (146.4, 120.6), 1.0)
    d.text("+", (103.2, 118.6), 1.2)
    d.text("+", (140, 111), 1.2)
    if a:
        d.text("ANALYSIS ONLY", (118.5, 100.6), 1.0)
        _bad(d)
    if power:
        _power(d)
    if ground:
        for at in VIAS:
            d.via(at, "GND", (0.5, 0.25))
        _ground(d)
    if feedback:
        d.track(["U1.5", (124.1, 115.91), (125.09, 116.9), "R2.1"], "FB")
        d.track(["R2.1", "R1.2"], "FB")
        d.track(["R1.1", (128.2, 118.5), ("V", "B"), (128.2, 120.5), (129.2, 121.5), (146.7, 121.5), (147.8, 120.4), (147.8, 107), ("V", "F")], "VOUT")
    s.board = d.done()
    return s


def _ground(d: Design) -> None:
    lost = d.drop("GND", pads=[p for p in ("U1.1", "C1.2", "C2.2", "C4.2", "R2.2", "C5.2", "C6.2", "C7.2", "C8.2")])
    assert not lost, lost
    for layer in "F12B":
        d.zone("GND", layer)
    d.pad("U1.9").SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
    d.stitch("GND", [(102, 126), (112, 126), (124, 126), (136, 126), (148, 126), (102, 100), (116, 103), (132, 113), (137, 113), (118, 122)], 1.5)


def _power(d: Design) -> None:
    d.zone("VIN", "F", [(104.2, 113.1), (118.3, 113), (118.3, 115), (112, 115), (110, 115.9), (104.2, 115.9)], priority=2, solid=True)
    d.zone("SW", "F", [(121.9, 104), (124.3, 104), (124.3, 111.4), (125.8, 111.4), (125.8, 112.4), (121.6, 112.4), (121.6, 111.6), (121.9, 111.3)], priority=3, solid=True)
    d.zone("VOUT", "F", [(128.4, 100.2), (148.9, 100.2), (148.9, 112.3), (143.1, 112.3), (143.1, 109.7), (146.7, 109.7), (146.7, 103.6), (131.1, 103.6), (131.1, 109.7), (128.4, 109.7)], priority=2, solid=True)
    d.track(["U1.7", (124.1, 113.36), "C3.1"], "BOOT", 0.4)
    d.track(["U1.6", (124.1, 114.64), "C4.1"], "VCC", 0.4)


def _bad(d: Design) -> None:
    d.track(["U1.8", (122.56, 107.6), (130.87, 107.6), "L1.1"], "SW", 0.8)
    d.track(["C3.2", (124.6, 111.4), (122.56, 109.4)], "SW", 0.4)
    d.track(["U1.7", (124.1, 113.36), "C3.1"], "BOOT", 0.4)
    d.track(["U1.6", (124.1, 114.64), "C4.1"], "VCC", 0.4)
    d.track(["J1.2", (105.5, 117.4), (104.2, 118.7), (104.2, 124.48), "C1.1"], "VIN", 1.5)
    d.track(["C1.1", "C2.1"], "VIN", 1.5)
    d.track(["C2.1", (114.6, 121.2), (114.6, 113.9), (115.1, 113.36), "U1.2"], "VIN", 0.6)
    d.track(["U1.3", (115.2, 114.64), (114.6, 114.1)], "VIN", 0.4)
    d.track(["L1.2", (137.53, 109.6), (138.4, 108.8), (147.6, 108.8), (147.6, 102.7), "C8.1", "C5.1"], "VOUT", 1.5)
    d.track([(145.5, 108.8), (144.5, 109.8), "J2.2"], "VOUT", 1.5)
    d.track(["U1.5", (122.56, 118.8), "R2.1"], "FB")
    d.track(["R2.1", "R1.2"], "FB")
    d.track(["R1.1", (127.5, 122.6), ("V", "B"), (131, 119), (136, 124.6), (137.5, 124.6), ("V", "F"), (137.53, 122)], "VOUT", 0.25)
    _ground(d)


STATES = {
    "k0-nets": lambda n, s: _state(n, s),
    "k1-rev-a": lambda n, s: _state(n, s, rev="A"),
    "k2-placed": lambda n, s: _state(n, s, rev="B"),
    "k3-power": lambda n, s: _state(n, s, rev="B", power=True),
    "k4-ground": lambda n, s: _state(n, s, rev="B", power=True, ground=True),
    "k5-rev-b": lambda n, s: _state(n, s, rev="B", power=True, ground=True, feedback=True),
}
