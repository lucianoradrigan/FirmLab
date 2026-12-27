"""KiCad's own windows for «Four-layer USB differential pair with a tuning profile» (gui/run.sh)."""
import time

import x11
from app import App


def stackup():
    app = App("pcbnew", "u2-profile", "kicad_pcb")
    app.snap("stackup", app.board_setup("Physical Stackup"))
    app.close()


def profile():
    """The arrow beside a cell asks KiCad for the value that gives the target impedance."""
    app = App("pcbnew", "u2-profile", "kicad_pcb")
    w = app.board_setup("Tuning Profiles")
    for x in (665, 885):
        x11.click(w.x + x, w.y + 192)
        time.sleep(0.8)
        x11.click(w.x + x, w.y + 192)
        time.sleep(1.2)
        x11.click(w.x + x + 48, w.y + 195)
        time.sleep(2)
    x11.click(w.x + 300, w.y + 270)
    time.sleep(1)
    app.snap("profile", w)
    app.close()


def classes():
    app = App("pcbnew", "u2-profile", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def drc():
    app = App("kicad", "u4-release", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [stackup, profile, classes, drc]
