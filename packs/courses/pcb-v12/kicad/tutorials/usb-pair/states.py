"""The states of «Four-layer USB differential pair with a tuning profile»: a USB-C connector, its protector and a CH340C.

Teaching stackup of board-stackup/. Figures from WCH's CH340 data sheet (full speed, 100 nF at V3) and ST's
USBLC6-2 (DS4260). Nobody has built it.
"""
import kit
import pcbnew
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State, cli

R = "Resistor_SMD:R_0603_1608Metric"
C = "Capacitor_SMD:C_0603_1608Metric"
BOX = (100.0, 100.0, 140.0, 122.0)
Y = 111.0
PLACE = {
    "J1": (103.7, Y, 270), "U1": (114, Y, 0), "U2": (126, Y - 1.275, 0), "R1": (111, 104.4, 0), "R2": (111, 117.6, 0), "F1": (116.5, 104.4, 0),
    "C1": (131.6, 104.4, 90), "C2": (119.6, 107.6, 90), "C3": (121.4, 103.2, 0), "J2": (137.2, 107.19, 0),
}
REFS = {
    "J1": (103.7, 104.6), "U1": (114, 113.8), "U2": (126, 115.8), "R1": (111, 102.8), "R2": (111, 119.2), "F1": (116.5, 102.4), "C1": (131.6, 102), "C2": (117.8, 107.6), "C3": (121.4, 101.6), "J2": (137.2, 104.6),
}
#: Width and gap KiCad's own calculator gives for 90 ohm on this stackup.
W, GAP = 0.32, 0.15
NOTES = """USB PAIR - rev 1
Target: 90 ohm differential, full speed (12 Mbit/s)
F.Cu over In1.Cu (GND), dielectric 0.18 mm, er 4.0
Width 0.32 mm, gap 0.15 mm: estimate, not measured
Before ordering: the maker's stackup, solver and coupon"""


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet() -> Sheet:
    usb = {n: "GND" for n in ("A1", "A12", "B1", "B12", "SH")} | {n: "VBUS" for n in ("A4", "A9", "B4", "B9")}
    return Sheet("USB-C to serial, full speed", parts={
        "J1": Part("Connector:USB_C_Receptacle_USB2.0_16P", "USB-C 2.0", "Connector_USB:USB_C_Receptacle_GCT_USB4105-xx-A_16P_TopMnt_Horizontal", u(16, 30),
                   usb | {"A5": "CC1", "B5": "CC2", "A6": "USB_D+", "B6": "USB_D+", "A7": "USB_D-", "B7": "USB_D-", "A8": "NC", "B8": "NC"}, text=(-7.62, -19.05)),
        "R1": Part("Device:R", "5k1", R, u(29, 40), {"1": "CC1", "2": "GND"}, text=(2.54, 0)),
        "R2": Part("Device:R", "5k1", R, u(35, 40), {"1": "CC2", "2": "GND"}, text=(2.54, 0)),
        "F1": Part("Device:Polyfuse", "500 mA", "Fuse:Fuse_1206_3216Metric", u(32, 18), {"1": "VBUS", "2": "5V"}, 90, text=(-2.54, -3.81)),
        "U1": Part("Power_Protection:USBLC6-2SC6", "USBLC6-2SC6", "Package_TO_SOT_SMD:SOT-23-6", u(43, 30),
                   {"1": "USB_D+", "2": "GND", "3": "USB_D-", "4": "USB_D-", "5": "VBUS", "6": "USB_D+"}, text=(2.54, -7.62)),
        "U2": Part("Interface_USB:CH340C", "CH340C", "Package_SO:SOIC-16_3.9x9.9mm_P1.27mm", u(63, 30),
                   {"1": "GND", "2": "TXD", "3": "RXD", "4": "V3", "5": "USB_D+", "6": "USB_D-", "7": "NC", "8": "NC", "9": "NC", "10": "NC", "11": "NC", "12": "NC", "13": "NC", "14": "NC", "15": "NC", "16": "5V"},
                   text=(5.08, -13.97)),
        "C1": Part("Device:C", "100n", C, u(43, 46), {"1": "5V", "2": "GND"}, text=(2.54, 0)),
        "C2": Part("Device:C", "100n", C, u(50, 46), {"1": "V3", "2": "GND"}, text=(2.54, 0)),
        "C3": Part("Device:C", "4u7", C, u(57, 46), {"1": "5V", "2": "GND"}, text=(2.54, 0)),
        "J2": Part("Connector_Generic:Conn_01x04", "5 V UART", "Connector_PinHeader_2.54mm:PinHeader_1x04_P2.54mm_Vertical", u(80, 28), {"1": "5V", "2": "TXD", "3": "RXD", "4": "GND"}, text=(2.54, 0), stubs={"1": 5.08}),
    }, flags={"5V": u(64, 48), "GND": u(70, 46), "VBUS": u(22, 18)}, rails=frozenset({"GND", "VBUS"}), notes=[
        (u(8, 9), "USB_D+ and USB_D-: the same name and one last character, + and -. That is how KiCad finds the pair."),
        (u(8, 11), "CH340C: full speed, 12 Mbit/s. TXD and RXD work at 5 V."),
    ])


def _refill(folder, name) -> None:
    """KiCad's own filler, with the project's rules read: it keeps the copper away from the connector's pegs."""
    pcb = folder / f"{name}.kicad_pcb"
    project = (folder / f"{name}.kicad_pro").read_text()
    cli("pcb", "drc", "--refill-zones", "--save-board", "-o", "/tmp/refill.rpt", str(pcb))
    (folder / f"{name}.kicad_pro").write_text(project)


def _state(name, scratch, *, board="", stack=True, profile=True, classes=True, rules=False) -> State:
    main, others = sheets(name, _sheet())
    # The connector's own pads are 0.194 mm from its pegs: GCT's drawing, not ours.
    s = State(sch=main, sheets=others, minimum={"min_hole_clearance": 0.19, "min_clearance": 0.15}, finish=_refill if board == "done" else None)
    if classes:
        s.classes, s.assign = [NetClass("USB", W, 0.15, more={"diff_pair_width": W, "diff_pair_gap": GAP, **({"tuning_profile": "USB2_90R"} if profile else {})}), NetClass("Power", 0.5, 0.2)], {"/USB_D*": "USB", "/VBUS": "Power", "/5V": "Power"}
    if not board:
        return s
    if stack:
        s.stackup = kit.stackup(controlled=True)
    if profile:
        s.project = {"tuning_profiles": {"meta": {"version": 0}, "tuning_profiles_impedance_geometric": [{
            "profile_name": "USB2_90R", "type": 1, "target_impedance": 90.0, "enable_time_domain_tuning": False, "via_prop_delay": 0, "via_overrides": [],
            "layer_entries": [{"signal_layer": "F.Cu", "top_reference_layer": "UNDEFINED", "bottom_reference_layer": "In1.Cu", "width": int(W * 1e6), "diff_pair_gap": int(GAP * 1e6), "delay": 5600300}]}]}}
    if rules:
        s.rules = """(rule usb_skew
\t(condition "A.hasNetclass('USB')")
\t(constraint skew (max 10mm) (within_diff_pairs)))"""
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS, layers=4)
    d.text("USB", (103.4, 118.6), 1.2)
    for i, t in enumerate(("5V", "TXD", "RXD", "GND")):
        d.text(t, (134.2, 107.19 + 2.54 * i), 0.9)
    d.text("5 V LOGIC", (134.6, 118.2), 1.0)
    if board in ("pair", "done"):
        _pair(d)
    if board == "done":
        d.widths = {"VBUS": 0.4, "5V": 0.4}
        d.track(["J1.A4", (112, 108.6), (115.1, 105.5), "F1.1"], "VBUS", 0.4)
        d.track(["J1.A9", (110.1, 113.4), ("V", "B"), (110.1, 108.6), ("V", "F")], "VBUS", 0.4)
        d.track([(116.2, Y), (114.9, 109.7), (114.9, 107.2), ("V", "F"), (115.1, 107), (115.1, 105.5)], "VBUS", 0.4, "B")
        left = d.route(skip=["GND", "USB_D+", "USB_D-", "VBUS"], grid=0.125)
        assert not left, left
        lost = d.drop("GND", pads=["C1.2", "C2.2", "C3.2", "R1.2", "R2.2", "U2.1", "J1.A1", "J1.A12"])
        assert not lost, lost
        for layer in ("F", "1", "2", "B"):
            d.zone("GND", layer)
        d.stitch("GND", [(116, 108), (121, 113.6), (116, 114.6), (110, 114.4), (138, 101.6), (138, 120), (120, 120), (102, 101.6), (102, 120.4)], 1.5)
        for i, line in enumerate(NOTES.split("\n")):
            d.text(line, (100, 126 + 2.2 * i), 1.2, layer=pcbnew.Cmts_User, left=True)
    s.board = d.done()
    return s


def _pair(d: Design) -> None:
    """Connector, protector, bridge: D+ above, D- below, on one layer."""
    h = (W + GAP) / 2
    x = 107.38
    for net, a, side in (("USB_D+", "J1.A6", -1), ("USB_D-", "J1.A7", 1)):
        pin, out, end = ("1", "6", "U2.5") if side < 0 else ("3", "4", "U2.6")
        ey = d.at(end)[1]
        d.track([a, (109, Y + 0.25 * side)], net, 0.2)
        d.track([(109, Y + 0.25 * side), (109.05, Y + h * side), (110.5, Y + h * side), (110.5 + 0.95 - h, Y + 0.95 * side), f"U1.{pin}"], net, W)
        d.track([f"U1.{pin}", f"U1.{out}"], net, W)
        d.track([f"U1.{out}", (116.8, Y + 0.95 * side), (116.8 + 0.95 - h, Y + h * side), (122.1, Y + h * side), (122.1 + abs(ey - Y - h * side), ey), end], net, W)
    # The protector's own ground and supply go down inside the pair, at its pins.
    d.track(["U1.2", (111.75, Y), ("V", "B")], "GND", 0.3)
    d.track(["U1.5", (116.2, Y), ("V", "B")], "VBUS", 0.3)
    d.track(["J1.B7", (x - 0.88, Y - 0.75), (x - 0.88, Y + 0.25), "J1.A7"], "USB_D-", 0.2)
    d.track(["J1.B6", (108.3, Y + 0.75), (108.75, Y + 1.2), ("V", "B"), (108.75, Y - 1.1), ("V", "F"), (108.75, Y - 0.25)], "USB_D+", 0.2)


STATES = {
    "u0-schematic": lambda n, s: _state(n, s, classes=False),
    "u1-placed": lambda n, s: _state(n, s, board="placed", stack=False, profile=False, classes=False),
    "u2-profile": lambda n, s: _state(n, s, board="placed"),
    "u3-pair": lambda n, s: _state(n, s, board="pair"),
    "u4-release": lambda n, s: _state(n, s, board="done", rules=True),
}
