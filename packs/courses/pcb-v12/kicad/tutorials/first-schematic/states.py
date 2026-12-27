"""The states of «a hierarchical sensor-node schematic»: Telemetry_Node, sheet by sheet (../node.py)."""
import kit
import node
from stepkit import State


def _state(name, boxes=True, pins=(), **done):
    main, others = kit.sheets(name, node.root(boxes, pins), {**node.EMPTY, **done})
    return State(sch=main, sheets=others if boxes else {})


def _board(name, scratch):
    """After F8: every part with its footprint, taken to its place; nothing routed yet."""
    main, others, parts = node.comps(name)
    d = node.board(name, scratch, parts)
    return State(sch=main, sheets=others, board=d.done(), minimum=node.MINIMUM)


STATES = {
    "a0-project": lambda n, _s: _state(n, boxes=False),
    "a1-three-sheets": lambda n, _s: _state(n),
    "a2-power": lambda n, _s: _state(n, Power=node.power(False)),
    "a3-labels": lambda n, _s: _state(n, Power=node.power(True)),
    "a4-sheet-pins": lambda n, _s: _state(n, pins=("Power",), Power=node.power(True)),
    "a5-mcu": lambda n, _s: _state(n, pins=("Power", "MCU"), Power=node.power(True), MCU=node.mcu()),
    "a6-sensors": lambda n, _s: _state(n, pins=("Power", "MCU", "Sensors_IO"), Power=node.power(True), MCU=node.mcu(), Sensors_IO=node.sensors()),
    "a7-board": _board,
}
