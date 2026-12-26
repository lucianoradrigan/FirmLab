"""The states of «enforce a real rule and test that DRC catches it», on the reference shield.

+3V3 is the supply net of the exercise: its class is Power, its tracks are 0.5 mm wide, and a
custom rule makes 0.50 mm the least DRC accepts. The last-but-one state breaks the rule on
purpose in one segment, next to C1.
"""
from pathlib import Path

import generate
import pcbnew
from stepkit import NetClass, State, reference_board, refill, tracks_of

RULE = '''
(rule "Power minimum example"
  (condition "A.hasNetclass('Power')")
  (constraint track_width (min 0.50mm)))
'''
# The fabricator's smallest values the board is held to (Board Setup, Constraints).
# What a new KiCad board allows before anyone decides: no clearance at all.
LOOSE = {"min_clearance": 0.0, "min_via_diameter": 0.5}
MINIMUM = {"min_clearance": 0.2, "min_track_width": 0.2, "min_via_diameter": 0.6, "min_through_hole_diameter": 0.3,
           "min_copper_edge_clearance": 0.5}
MM = pcbnew.FromMM


def _board(name: str, scratch: Path, supply: float | None, thin: float | None = None) -> pcbnew.BOARD:
    b = reference_board(name, scratch)
    if supply:
        for t in tracks_of(b, "+3V3"):
            t.SetWidth(MM(supply))
    if thin:
        # C1's own stub, from its supply pad up to the via: the shortest +3V3 track near C1.
        near = min(tracks_of(b, "+3V3"), key=lambda t: abs(pcbnew.ToMM(t.GetStart().x) - 106.05) + abs(pcbnew.ToMM(t.GetStart().y) - 152.0))
        near.SetWidth(MM(thin))
    return refill(b)


def start(name, scratch):
    return State(sch=generate.schematic(name), board=_board(name, scratch, 0.5), minimum=LOOSE)


def constraints(name, scratch):
    return State(sch=generate.schematic(name), board=_board(name, scratch, 0.5), minimum=MINIMUM)


def power_class(name, scratch):
    return State(sch=generate.schematic(name), board=_board(name, scratch, 0.5), minimum=MINIMUM,
                 classes=[NetClass("Power", 0.25)], assign={"+3V3": "Power"})


def power_width(name, scratch):
    return State(sch=generate.schematic(name), board=_board(name, scratch, 0.5), minimum=MINIMUM,
                 classes=[NetClass("Power", 0.5)], assign={"+3V3": "Power"})


def _ruled(name, scratch, thin=None):
    return State(sch=generate.schematic(name), board=_board(name, scratch, 0.5, thin), minimum=MINIMUM,
                 classes=[NetClass("Power", 0.5)], assign={"+3V3": "Power"}, rules=RULE)


def ruled(name, scratch):
    return _ruled(name, scratch)


def broken(name, scratch):
    return _ruled(name, scratch, thin=0.25)


STATES = {"p0-start": start, "p1-minimums": constraints, "p2-power-class": power_class, "p3-power-width": power_width,
          "p4-custom-rule": ruled, "p5-thin-segment": broken, "p6-repaired": ruled}
