"""The states of «Design a thermal via array»: a DRV8833 motor driver whose exposed pad gives its heat to GND.

Texas Instruments' data sheet (SLVSAR1E) says that the PowerPAD is GND and must be joined to copper, with
vias when that copper is on the other side; drawing PWP0016C gives the land pattern, whose solder mask
covers part of the pad. A teaching design: nobody has built it.
"""
import pcbnew
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

BOX = (100.0, 100.0, 141.0, 126.0)
PLACE = {"U1": (117, 113, 0), "J3": (103.6, 109.25, 270), "J1": (131.4, 114.55, 90), "J2": (138.4, 105.68, 0), "C1": (126.2, 113.33, 0), "R1": (109.2, 110.5, 180), "R2": (109.2, 115.5, 180), "C2": (122.7, 112.03, 0), "C3": (122.7, 114.3, 0)}
REFS = {"U1": (117, 109.4), "J3": (103.6, 105.2), "J1": (131.4, 108.3), "J2": (138.4, 103.2), "C1": (126.2, 111.6), "R1": (109.2, 107.6), "R2": (109.2, 118.4), "C2": (122.7, 109.6), "C3": (122.7, 117.4)}
#: Under the solder mask and not under the paste: the mask's window is 2.46 × 2.31 mm, and the copper 3.4 × 5.
ARRAY = [(117 + x, 113 + y) for y in (-2.15, -1.5, 1.5, 2.15) for x in (-1.2, -0.4, 0.4, 1.2)]


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet() -> Sheet:
    return Sheet("Motor driver: where its heat goes", parts={
        "U1": Part("Driver_Motor:DRV8833PWP", "DRV8833PWP", "Package_SO:HTSSOP-16-1EP_4.4x5mm_P0.65mm_EP3.4x5mm_Mask2.46x2.31mm", u(36, 34),
                   {"1": "nSLEEP", "2": "AOUT1", "3": "AISEN", "4": "AOUT2", "5": "BOUT2", "6": "BISEN", "7": "BOUT1", "8": "nFAULT", "9": "BIN1", "10": "BIN2",
                    "11": "VCP", "12": "VM", "13": "GND", "14": "VINT", "15": "AIN2", "16": "AIN1", "17": "GND"}, text=(7.62, -17.78), stubs={"17": 7.62}),
        "J1": Part("Connector_Generic:Conn_01x02", "5 V motor", "Connector_JST:JST_XH_B2B-XH-A_1x02_P2.50mm_Vertical", u(54, 20), {"1": "VM", "2": "GND"}, text=(2.54, 0), stubs={"2": 7.62}),
        "J2": Part("Connector_Generic:Conn_01x07", "To the MCU", "Connector_PinHeader_2.54mm:PinHeader_1x07_P2.54mm_Vertical", u(16, 34),
                   {"1": "nSLEEP", "2": "AIN1", "3": "AIN2", "4": "GND", "5": "BIN2", "6": "BIN1", "7": "nFAULT"}, 180, text=(-3.81, -11.43), stubs={"4": 12.7}),
        "J3": Part("Connector_Generic:Conn_01x04", "Two motors", "Connector_JST:JST_XH_B4B-XH-A_1x04_P2.50mm_Vertical", u(54, 34),
                   {"1": "AOUT1", "2": "AOUT2", "3": "BOUT2", "4": "BOUT1"}, text=(2.54, 0)),
        "R1": Part("Device:R", "0R2", "Resistor_SMD:R_0805_2012Metric", u(39, 50), {"1": "AISEN", "2": "GND"}, text=(2.54, 0)),
        "R2": Part("Device:R", "0R2", "Resistor_SMD:R_0805_2012Metric", u(45, 50), {"1": "BISEN", "2": "GND"}, text=(2.54, 0)),
        "C1": Part("Device:C", "10u", "Capacitor_SMD:C_0805_2012Metric", u(57, 50), {"1": "VM", "2": "GND"}, text=(2.54, 0)),
        "C2": Part("Device:C", "2u2", "Capacitor_SMD:C_0603_1608Metric", u(63, 50), {"1": "VINT", "2": "GND"}, text=(2.54, 0)),
        "C3": Part("Device:C", "10n", "Capacitor_SMD:C_0603_1608Metric", u(51, 50), {"1": "VCP", "2": "VM"}, text=(2.54, 0)),
    }, flags={"VM": u(22, 47), "GND": u(27, 47), "VINT": u(17, 47)}, rails=frozenset({"GND"}), notes=[
        (u(9, 13), "Pin 17 is the PowerPAD: SLVSAR1E says that it must be connected to ground."),
        (u(9, 15), "R1 and R2 limit each motor to 0.2 V / 0.2 ohm = 1 A. nFAULT needs a pull-up at the MCU."),
    ])


def _state(name, scratch, *, routed=False, vias=(), planes=False) -> State:
    main, others = sheets(name, _sheet())
    s = State(sch=main, sheets=others, classes=[NetClass("Motor", 0.6, 0.2)], assign={"/VM": "Motor", "/?OUT?": "Motor"})
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS)
    d.widths = {"VM": 0.8, "AOUT1": 0.6, "AOUT2": 0.6, "BOUT1": 0.6, "BOUT2": 0.6, "VCP": 0.2, "VINT": 0.3}
    if routed:
        _route(d)
    for at in vias:
        d.via(at, "GND")
    if planes:
        assert not d.drop("GND", pads=["C1.2", "C2.2", "R1.2", "R2.2"])
        d.zone("GND", "F")
        d.zone("GND", "B")
        d.pad("U1.17").SetLocalZoneConnection(pcbnew.ZONE_CONNECTION_FULL)
        d.stitch("GND", [(110, 123.5), (117, 123.5), (124, 123.5), (110, 102.5), (117, 102.5), (102.2, 124), (102.2, 102)], 1.5)
    s.board = d.done()
    return s


def _route(d: Design) -> None:
    # The motors: they separate one after the other, and leave room for R1 and R2 between them.
    for net, pin, end, start in (("AOUT1", 2, "J3.1", 112.7), ("AISEN", 3, "R1.1", 112.2), ("AOUT2", 4, "J3.2", 111.8), ("BOUT2", 5, "J3.3", 111.8), ("BISEN", 6, "R2.1", 112.2), ("BOUT1", 7, "J3.4", 112.7)):
        a, b = d.at(f"U1.{pin}"), d.at(end)
        turn = (start - abs(a[1] - b[1]), b[1])
        d.track([f"U1.{pin}", (start, a[1]), turn], net, 0.4)
        d.track([turn, b], net, 0.6)
    d.track(["U1.13", (117, d.at("U1.13")[1])], "GND", 0.4)
    d.track(["U1.12", "C1.1"], "VM", 0.4)
    d.track(["C3.2", (123.475, 113.33)], "VM", 0.4)
    d.track(["C1.1", (125.2, 115.4), (127.2, 117.4), (129.6, 117.4), (131.4, 115.6), "J1.1"], "VM", 0.8)
    d.track(["U1.14", "C2.1"], "VINT")
    d.track(["U1.11", "C3.1"], "VCP")
    for net, *pts in (
        ("AIN1", "U1.16", (121, 110.73), (121.4, 110.35), (125.8, 110.35), (128.6, 107.55), (134.5, 107.55), (135.17, 108.22), "J2.2"),
        ("AIN2", "U1.15", (121, 111.38), (121.4, 110.95), (126.05, 110.95), (128.85, 108.15), (134.2, 108.15), (136.81, 110.76), "J2.3"),
        ("BIN2", "U1.10", (121, 114.62), (121.8, 115.4), (123.4, 115.4), (126.65, 118.65), (133.2, 118.65), (136.01, 115.84), "J2.5"),
        ("BIN1", "U1.9", (121, 115.27), (121.75, 116.02), (123.15, 116.02), (126.4, 119.27), (135.2, 119.27), (136.09, 118.38), "J2.6"),
        ("nFAULT", "U1.8", (113.6, 115.8), (113.6, 119.4), (115.12, 120.92), "J2.7"),
        ("nSLEEP", "U1.1", (113.6, 110.2), (113.6, 107), (114.92, 105.68), "J2.1"),
    ):
        d.track(pts, net, 0.2)


STATES = {
    "t0-placed": lambda n, s: _state(n, s),
    "t1-routed": lambda n, s: _state(n, s, routed=True),
    "t2-array": lambda n, s: _state(n, s, routed=True, vias=ARRAY),
    "t3-open-in-pad": lambda n, s: _state(n, s, routed=True, vias=[(117 + x, 113 + y) for x in (-0.8, 0, 0.8) for y in (-0.75, 0, 0.75)], planes=True),
    "t4-release": lambda n, s: _state(n, s, routed=True, vias=ARRAY, planes=True),
}
