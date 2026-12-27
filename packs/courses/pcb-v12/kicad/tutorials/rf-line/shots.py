"""KiCad's own windows for «50 ohm RF microstrip and connector launch» (gui/run.sh)."""
import time

import x11
from app import App


def stackup():
    app = App("pcbnew", "r2-profile", "kicad_pcb")
    app.snap("stackup", app.board_setup("Physical Stackup"))
    app.close()


def profile():
    """The arrow beside a cell asks KiCad for the width that gives 50 ohm, and for its delay."""
    app = App("pcbnew", "r2-profile", "kicad_pcb")
    w = app.board_setup("Tuning Profiles")
    for x in (665, 775):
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
    app = App("pcbnew", "r2-profile", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def drc():
    app = App("kicad", "r5-release", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [stackup, profile, classes, drc]
