"""KiCad's own windows for «ADC noise, settling, filtering and repeatable evidence» (gui/run.sh)."""
import time

import x11
from app import App


def erc():
    app = App("eeschema", "n1-notes", "kicad_sch")
    app.menu("Inspect", "Electrical Rules Checker")
    w = app.dialog()
    x11.click(w.x + w.w - 63, w.y + w.h - 24)
    time.sleep(2.5)
    x11.click(w.x + 76, w.y + w.h - 74)
    time.sleep(0.8)
    app.snap("erc", w)
    app.close()


def classes():
    app = App("pcbnew", "n4-rev-b", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def drc():
    """The noisy revision: KiCad finds nothing wrong with it."""
    app = App("kicad", "n2-rev-a", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [erc, classes, drc]
