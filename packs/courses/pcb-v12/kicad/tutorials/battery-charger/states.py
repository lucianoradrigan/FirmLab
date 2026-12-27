"""The states of the laboratory «Rechargeable battery: MCP73831 charger, 3.3 V LDO and disconnect».

The charger has the values of the course's own linear charger (packs/circuits/power-linear.json): PROG 2 kΩ,
which asks for 500 mA, 4.7 uF at each side and a 2 A fuse beside the cell. A three-pin jumper joins the
cell to the charger or to the LDO, never to both. A teaching design: nobody has built it, and it charges
nothing until a person with experience has reviewed it.
"""
from kit import Child, Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

R = "Resistor_SMD:R_0603_1608Metric"
C = "Capacitor_SMD:C_0603_1608Metric"
C8 = "Capacitor_SMD:C_0805_2012Metric"
TP = "TestPoint:TestPoint_Pad_D1.5mm"
RAILS = frozenset({"GND"})
FILE = "POWER_CHARGE.kicad_sch"

BOX = (100.0, 100.0, 152.0, 124.0)
PLACE = {
    "J1": (103.7, 110, 270), "R1": (110.6, 109.1, 0), "R2": (110.6, 110.9, 0), "F2": (110.6, 104.2, 0), "D2": (115.4, 105.6, 270), "C1": (118.7, 105.55, 270),
    "U1": (122.8, 106.6, 180), "R3": (120.6, 110.6, 270), "C2": (126.7, 106.6, 270), "D1": (124.6, 110.6, 270), "R4": (124.6, 114.2, 270),
    "JP1": (131.2, 104.4, 0), "F1": (136.4, 104.6, 0), "J2": (143.6, 104.5, 0), "U2": (139.4, 110.8, 0), "C3": (135.6, 110.8, 270), "C4": (142.9, 110.8, 270),
    "J3": (148.6, 113.4, 90), "TP1": (112, 120, 0), "TP2": (128, 120, 0), "TP3": (138, 120, 0), "TP4": (146, 120, 0),
}
REFS = {
    "J1": (103.4, 115.6), "R1": (110.6, 107.6), "R2": (110.6, 112.4), "F2": (110.6, 102.3), "D2": (115.4, 102.3), "C1": (118.7, 103.1), "U1": (122.8, 104.2), "R3": (118.9, 110.6),
    "C2": (126.7, 104.1), "D1": (126.6, 110.6), "R4": (126.4, 114.2), "JP1": (134.4, 107.4), "F1": (136.4, 102.8), "J2": (148.9, 104.5), "U2": (139.4, 113.4), "C3": (133.9, 110.8),
    "C4": (144.6, 110.8), "J3": (145.4, 114.6), "TP1": (112, 118), "TP2": (128, 118), "TP3": (138, 118), "TP4": (146, 118),
}
LABELS = {"TP1": "USB5V", "TP2": "BATT", "TP3": "3V3", "TP4": "GND"}


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _child(step: int) -> Sheet:
    """step: 0 empty, 1 USB input, 2 charger, 3 cell and jumper, 4 LDO, 5 notes."""
    if step == 0:
        return Sheet("POWER_CHARGE")
    p = {
        "J1": Part("Connector:USB_C_Receptacle_PowerOnly_6P", "USB-C, 5 V", "Connector_USB:USB_C_Receptacle_GCT_USB4125-xx-x_6P_TopMnt_Horizontal", u(14, 28),
                   {"A5": "CC1", "B5": "CC2", "A9": "VBUS", "B9": "VBUS", "A12": "GND", "B12": "GND", "SH": "GND"}, text=(-7.62, -16.51)),
        "R1": Part("Device:R", "5k1", R, u(30, 28), {"1": "CC1", "2": "GND"}, text=(2.54, 0)),
        "R2": Part("Device:R", "5k1", R, u(36, 28), {"1": "CC2", "2": "GND"}, text=(2.54, 0)),
        "F2": Part("Device:Polyfuse", "1 A", "Fuse:Fuse_1206_3216Metric", u(42, 28), {"1": "VBUS", "2": "USB5V"}, text=(2.54, 0)),
        "D2": Part("Device:D_Zener", "TVS 5 V", "Diode_SMD:D_SOD-123F", u(50, 28), {"1": "USB5V", "2": "GND"}, 270, text=(2.54, 0)),
        "C1": Part("Device:C", "4u7", C8, u(58, 28), {"1": "USB5V", "2": "GND"}, text=(2.54, 0)),
    }
    notes = [(u(6, 13), "R1 and R2 ask the source for 5 V. They do not ask for more current than it offers.")]
    flags = {"USB5V": u(66, 26), "GND": u(66, 31)}
    if step >= 2:
        p |= {
            "U1": Part("Battery_Management:MCP73831-2-OT", "MCP73831T-2ACI/OT", "Package_TO_SOT_SMD:SOT-23-5", u(16, 50),
                       {"4": "USB5V", "2": "GND", "3": "CHG_OUT", "5": "PROG", "1": "STAT"}, text=(2.54, -8.89)),
            "R3": Part("Device:R", "2k", R, u(6, 54), {"1": "PROG", "2": "GND"}, text=(2.54, 0)),
            "C2": Part("Device:C", "4u7", C8, u(28, 50), {"1": "CHG_OUT", "2": "GND"}, text=(2.54, 0)),
            "R4": Part("Device:R", "1k", R, u(36, 46), {"1": "USB5V", "2": "LED_A"}, text=(2.54, 0)),
            "D1": Part("Device:LED", "red", "LED_SMD:LED_0603_1608Metric", u(36, 56), {"1": "STAT", "2": "LED_A"}, 90, text=(5.08, -1.27)),
        }
        notes.append((u(6, 39), "R3: 1000 V / 2 k = 500 mA. The cell must allow it: a small one asks for less."))
    if step >= 3:
        p |= {
            "JP1": Part("Jumper:Jumper_3_Open", "CHARGE / RUN", "Connector_PinHeader_2.54mm:PinHeader_1x03_P2.54mm_Vertical", u(48, 48),
                        {"1": "CHG_OUT", "2": "BATT_PROT", "3": "LDO_IN" if step >= 4 else "NC"}, text=(-5.08, -5.08)),
            "F1": Part("Device:Fuse", "2 A", "Fuse:Fuse_1206_3216Metric", u(59, 48), {"1": "BATT_PROT", "2": "CELL"}, text=(2.54, 0)),
            "J2": Part("Connector_Generic:Conn_01x02", "Protected cell", "Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical", u(73, 48), {"1": "CELL", "2": "GND"}, text=(2.54, 0), stubs={"2": 5.08}),
        }
        notes.append((u(43, 41), "JP1 joins the cell to one side only: charging and running never coincide."))
    if step >= 4:
        p |= {
            "U2": Part("Regulator_Linear:TLV75533PDBV", "TLV75533PDBV", "Package_TO_SOT_SMD:SOT-23-5", u(20, 70), {"1": "LDO_IN", "3": "LDO_IN", "2": "GND", "4": "NC", "5": "3V3"}, text=(-5.08, -7.62)),
            "C3": Part("Device:C", "1u", C, u(9, 70), {"1": "LDO_IN", "2": "GND"}, text=(2.54, 0)),
            "C4": Part("Device:C", "1u", C, u(30, 70), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        }
        for i, (ref, net) in enumerate((("TP1", "USB5V"), ("TP2", "BATT_PROT"), ("TP3", "3V3"), ("TP4", "GND"))):
            p[ref] = Part("Connector:TestPoint", net, TP, u(42 + 7 * i, 68), {"1": net}, text=(2.54, -2.54), bom=False)
        flags["LDO_IN"] = u(68, 60)
    if step >= 5:
        notes += [(u(6, 62.5), "U2 needs 3.3 V + 0.238 V at 500 mA (SBVS320D): below 3.54 V the rail falls with the cell."),
                  (u(6, 77), "CELL: one Li-ion or Li-Po, 4.2 V, with its own protection, that accepts 500 mA. Never LiFePO4, never two in series."),
                  (u(6, 79), "U1 does not measure the cell's temperature: to build this, choose a charger with an NTC input and ask for a review.")]
    s = Sheet("POWER_CHARGE: USB-C, charger, cell and 3.3 V", parts=p, flags=flags, rails=RAILS, notes=notes, paper="A3")
    if step >= 4:
        s.ports = {"3V3": ("output", u(74, 68), "right"), "GND": ("passive", u(74, 72), "right")}
    return s


def _schematic(name: str, step: int) -> tuple[str, dict[str, str]]:
    root = Sheet("SensorNode_Power_V9", rails=RAILS)
    root.children = {"POWER_CHARGE": Child(FILE, u(16, 20), (45.72, 20.32), right={"3V3": "output", "GND": "passive"} if step >= 4 else {})}
    if step >= 4:
        root.parts["J3"] = Part("Connector_Generic:Conn_01x02", "Load", "Connector_JST:JST_PH_B2B-PH-K_1x02_P2.00mm_Vertical", u(46, 22), {}, text=(2.54, 0))
        root.wires = [["POWER_CHARGE.3V3", "J3.1"], ["POWER_CHARGE.GND", u(42, 24), u(42, 23), "J3.2"]]
        root.labels = [("3V3", u(37, 22), "right")]
    return sheets(name, root, {"POWER_CHARGE": _child(step)})


def _state(name, scratch, *, step=5, board="") -> State:
    main, others = _schematic(name, step)
    s = State(sch=main, sheets=others, classes=[NetClass("Power", 0.6, 0.2)],
              assign={f"*{n}": "Power" for n in ("VBUS", "USB5V", "CHG_OUT", "BATT_PROT", "CELL", "LDO_IN", "3V3")})
    if not board:
        return s
    place, refs = dict(PLACE), dict(REFS)
    if board == "far":
        place["C4"], refs["C4"] = (116.6, 117.6, 0), (116.6, 116)
        place["TP1"], refs["TP1"] = (108, 120, 0), (108, 118)
    d = Design(name, netlist(name, main, others), BOX, place, scratch=scratch, refs=refs)
    d.widths = dict.fromkeys(("VBUS", "USB5V", "CHG_OUT", "BATT_PROT", "CELL", "LDO_IN", "3V3"), 0.6)
    for ref, text in LABELS.items():
        x, y, _ = place[ref]
        d.text(text, (x, y + 2), 0.9)
    d.text("+", (140.2, 104.5), 1.2)
    d.text("CHARGE", (131.2, 102), 0.8)
    d.text("RUN", (131.2, 112), 0.8)
    if board != "placed":
        left = d.route(skip=["GND"])
        assert not left, left
        lost = d.drop("GND")
        assert not lost, lost
        d.zone("GND", "F")
        d.zone("GND", "B")
        d.stitch("GND", [(102, 102), (150, 102), (102, 122), (150, 122), (120, 122), (133, 122), (116, 113), (131, 115)], 1.5)
    s.board = d.done()
    return s


STATES = {
    "b0-sheet": lambda n, s: _state(n, s, step=0),
    "b1-usb": lambda n, s: _state(n, s, step=1),
    "b2-charger": lambda n, s: _state(n, s, step=2),
    "b3-cell": lambda n, s: _state(n, s, step=3),
    "b4-regulator": lambda n, s: _state(n, s, step=4),
    "b5-notes": lambda n, s: _state(n, s),
    "b6-placed": lambda n, s: _state(n, s, board="placed"),
    "b7-rev-a": lambda n, s: _state(n, s, board="far"),
    "b8-rev-b": lambda n, s: _state(n, s, board="near"),
}
