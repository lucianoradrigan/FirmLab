"""The states of «make the physical stackup explicit»: Telemetry_Node before a single track (../node.py)."""
import kit
import node
import pcbnew
from stepkit import NetClass, State

CLASSES = [NetClass("Power", 0.5, 0.2, 0.8, 0.4), NetClass("Sensitive", 0.25, 0.3)]
NOTES = """FABRICATION NOTES - Telemetry_Node rev 1
1. Copper layers: 4
   F.Cu parts, In1.Cu GND, In2.Cu 3V3, B.Cu signals
2. Finished thickness 1.6 mm, tolerance 10 %
3. ENIG finish, green mask, white legend
4. No controlled impedance
5. Stackup: teaching example, not a fabricator's"""


def _state(name, scratch, *, layers=4, stack=True, minimum=True, classes=True, outline=True, note=False):
    main, others, parts = node.comps(name)
    d = node.board(name, scratch, parts, layers=layers, outline=outline)
    if note:
        for i, line in enumerate(NOTES.split("\n")):
            d.text(line, (100, 149 + 2.2 * i), 1.2, layer=pcbnew.Cmts_User, left=True)
    return State(sch=main, sheets=others, board=d.done(), minimum={**node.MINIMUM, **({"min_track_width": 0.127, "min_clearance": 0.127} if minimum else {"min_track_width": 0.0, "min_clearance": 0.0})},
                 stackup=kit.stackup() if stack else "",
                 classes=CLASSES if classes else [], assign={"*VIN_RAW": "Power", "/VIN": "Power", "/3V3": "Power", "*VIN_SENSE": "Sensitive"} if classes else {})


STATES = {
    "b0-two-layers": lambda n, s: _state(n, s, layers=2, stack=False, minimum=False, classes=False, outline=False),
    "b1-four-layers": lambda n, s: _state(n, s, stack=False, minimum=False, classes=False, outline=False),
    "b2-stackup": lambda n, s: _state(n, s, minimum=False, classes=False, outline=False),
    "b3-minimums": lambda n, s: _state(n, s, classes=False, outline=False),
    "b4-classes": lambda n, s: _state(n, s, outline=False),
    "b5-outline": _state,
    "b6-notes": lambda n, s: _state(n, s, note=True),
}
