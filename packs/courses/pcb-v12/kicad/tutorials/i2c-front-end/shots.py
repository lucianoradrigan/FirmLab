"""KiCad's own windows for «I²C pull-ups, connector ESD and bus routing» (gui/run.sh)."""
import time

import x11
from app import App


def classes():
    app = App("pcbnew", "i4-routed", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def routing():
    """SDA leaving the protector, with X: the plane under it is already there."""
    app = App("pcbnew", "i3-placed", "kicad_pcb")
    app.fit((100, 100, 136, 124))
    x11.move(*app.at(111.34, 112.05))
    x11.key("x")
    x11.click(*app.at(111.34, 112.05))
    x11.move(*app.at(119, 112.05))
    time.sleep(1)
    app.snap("routing")
    app.close()


def drc():
    app = App("pcbnew", "i5-release", "kicad_pcb")
    app.menu("Inspect", "Design Rules Checker")
    w = app.resize(app.dialog(), 890, 515, 175, 140)
    x11.click(w.x + w.w - 63, w.y + w.h - 45)
    time.sleep(3)
    x11.focus(w.id)
    time.sleep(1)
    app.snap("drc", w)
    app.close()


SHOTS = [classes, routing, drc]
