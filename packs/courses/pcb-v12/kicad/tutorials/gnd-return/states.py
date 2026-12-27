"""The states of «GND reference, power zones, and return paths»: Telemetry_Node, plane by plane (../node.py)."""
import kit
import node
from stepkit import State

BUS = ("I2C_SDA", "I2C_SCL")
#: Across In1.Cu, under the bus, from the bottom edge up: the copy that shows what a cut does.
SLOT = [(134.0, 128.0), (135.6, 128.0), (135.6, 144.6), (134.0, 144.6)]


def _state(name, scratch, *, gnd=True, supply=True, bus=True, stitch=True, cut=False, rest=True):
    main, others, parts = node.comps(name)
    d = node.board(name, scratch, parts)
    node.route(d)
    if stitch:
        node.stitch(d)
    if not rest:
        d.without(*(n for n in d.nets if not n.startswith("unconnected") and not n.endswith(("GND", "3V3", *BUS))))
    d.without(*([] if gnd else ["GND"]), *([] if supply else ["3V3"]), *([] if bus else BUS))
    if gnd:
        d.zone("GND", "1", name="GND_PLANE")
    if supply:
        d.zone("3V3", "2", name="3V3_PLANE")
    if stitch:
        d.zone("GND", "F")
        d.zone("GND", "B")
    if cut:
        d.zone(None, "1", SLOT, keepout=True, name="CUT_FOR_THE_TEST")
    return State(sch=main, sheets=others, board=d.done(), minimum=node.MINIMUM, stackup=kit.stackup())


STATES = {
    "c0-placed": lambda n, s: _state(n, s, gnd=False, supply=False, bus=False, stitch=False, rest=False),
    "c1-gnd": lambda n, s: _state(n, s, supply=False, bus=False, stitch=False, rest=False),
    "c2-supply": lambda n, s: _state(n, s, bus=False, stitch=False, rest=False),
    "c3-bus": lambda n, s: _state(n, s, stitch=False, rest=False),
    "c4-stitched": lambda n, s: _state(n, s, rest=False),
    "c5-cut": lambda n, s: _state(n, s, cut=True, rest=False),
    "c6-release": _state,
}
