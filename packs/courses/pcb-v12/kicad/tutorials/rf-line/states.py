"""The states of «50 ohm RF microstrip and connector launch»: an edge SMA, a line and a 50 ohm load standing for the chip.

Teaching stackup of board-stackup/; KiCad's own calculator gives the width. Nobody has built it or measured it.
"""
import kit
import pcbnew
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import NetClass, State

BOX = (100.0, 100.0, 126.0, 116.0)
Y = 108.0
PLACE = {"J1": (102.79, Y, 180), "C1": (117.51, Y, 0), "R1": (120.6, Y, 0)}
REFS = {"J1": (108.6, 102.2), "C1": (117.51, 106.4), "R1": (120.6, 106.4)}
W = 0.35
#: The window in In1.Cu under the connector's centre pad: there the reference is In2.Cu.
WINDOW = [(99.5, Y - 1.05), (105.7, Y - 1.05), (105.7, Y + 1.05), (99.5, Y + 1.05)]
NOTES = """RF LINE - rev 1
Target: 50 ohm, F.Cu over In1.Cu, 0.18 mm, er 4.0
Width 0.35 mm: KiCad's estimate, not measured
Connector: check its drawing and the board's 1.6 mm
Before ordering: the maker's stackup, solver and coupon"""


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet() -> Sheet:
    return Sheet("50 ohm line: connector, DC block and load", parts={
        "J1": Part("Connector:Conn_Coaxial", "SMA 132289", "Connector_Coaxial:SMA_Amphenol_132289_EdgeMount", u(14, 24), {"1": "RF_IN", "2": "GND"}, 180, text=(-3.81, -5.08)),
        "C1": Part("Device:C", "100p C0G", "Capacitor_SMD:C_0402_1005Metric", u(28, 24), {"1": "RF_IN", "2": "RF_LOAD"}, 90, text=(-3.81, -5.08)),
        "R1": Part("Device:R", "49R9", "Resistor_SMD:R_0402_1005Metric", u(40, 28), {"1": "RF_LOAD", "2": "GND"}, text=(2.54, 0)),
    }, flags={"GND": u(48, 30)}, rails=frozenset({"GND"}), notes=[
        (u(8, 13), "R1 stands for the chip: a known 50 ohm load, so that the line can be measured alone."),
        (u(8, 15), "RF_IN: 50 ohm. The connector's centre pad is not."),
    ])


def _state(name, scratch, *, board="", stack=True, line=False, rest=False, window=False) -> State:
    main, others = sheets(name, _sheet())
    s = State(sch=main, sheets=others, minimum={"min_copper_edge_clearance": 0.2})
    if not board:
        return s
    if stack:
        s.stackup = kit.stackup(controlled=True)
        s.classes, s.assign = [NetClass("RF50", W, 0.4, more={"tuning_profile": "RF50_L1"})], {"/RF_*": "RF50"}
        s.project = {"tuning_profiles": {"meta": {"version": 0}, "tuning_profiles_impedance_geometric": [{
            "profile_name": "RF50_L1", "type": 0, "target_impedance": 50.0, "enable_time_domain_tuning": False, "via_prop_delay": 0, "via_overrides": [],
            "layer_entries": [{"signal_layer": "F.Cu", "top_reference_layer": "UNDEFINED", "bottom_reference_layer": "In1.Cu", "width": int(W * 1e6), "diff_pair_gap": 0, "delay": 0}]}]}}
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS, layers=4)
    d.text("50 OHM", (112, 104.6), 1.2)
    if line:
        d.track(["J1.1", "C1.1"], "RF_IN", W)
        d.track(["C1.2", "R1.1"], "RF_LOAD", W)
    if window:
        d.zone(None, "1", WINDOW, keepout=True, name="LAUNCH_WINDOW")
    if rest:
        for layer in ("F", "1", "2", "B"):
            d.zone("GND", layer, clearance=0.45, solid=True, inset=0.25)
        for i in range(8):
            for side in (-1, 1):
                d.via((106.6 + 1.4 * i, Y + 1.2 * side), "GND")
        for x, y in ((106.1, 103), (106.1, 104.6), (106.1, 111.4), (106.1, 113), (122.2, Y - 0.6), (122.2, Y + 0.6), (125, 101), (125, 115), (125, Y), (116, 114), (116, 102)):
            d.via((x, y), "GND")
        for i, t in enumerate(NOTES.split("\n")):
            d.text(t, (100, 120 + 2.2 * i), 1.2, layer=pcbnew.Cmts_User, left=True)
    s.board = d.done()
    return s


STATES = {
    "r0-schematic": lambda n, s: _state(n, s),
    "r1-placed": lambda n, s: _state(n, s, board="yes", stack=False),
    "r2-profile": lambda n, s: _state(n, s, board="yes"),
    "r3-line": lambda n, s: _state(n, s, board="yes", line=True),
    "r4-plain": lambda n, s: _state(n, s, board="yes", line=True, rest=True),
    "r5-release": lambda n, s: _state(n, s, board="yes", line=True, rest=True, window=True),
}
