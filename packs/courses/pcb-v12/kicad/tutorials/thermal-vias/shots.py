"""KiCad's own windows for «Design a thermal via array» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (100, 100, 141, 126)
MASK_PASTE = "00000000_00000000_00000000_02002022"  # F.Mask, F.Paste, F.Silkscreen and Edge.Cuts


def constraints():
    app = App("pcbnew", "t4-release", "kicad_pcb")
    app.snap("constraints", app.board_setup("Constraints"))
    app.close()


def via():
    app = App("pcbnew", "t4-release", "kicad_pcb")
    app.fit(OUTLINE)
    x11.click(*app.at(118.2, 110.85))
    time.sleep(1)
    x11.key("e")
    app.snap("via", app.dialog())
    app.close()


def pad():
    app = App("pcbnew", "t4-release", "kicad_pcb")
    app.fit(OUTLINE)
    x11.click(*app.at(117, 114.5))
    time.sleep(1)
    x11.key("e")
    w = app.dialog()
    box = (w.x, w.y, w.x + 700, w.y + 560)
    app.snap("pad", box=box)
    x11.click(w.x + 136, w.y + 22)
    time.sleep(1)
    app.snap("pad-zones", box=box)
    app.close()


def paste():
    app = App("pcbnew", "t4-release", "kicad_pcb", layers=MASK_PASTE)
    app.fit(OUTLINE)
    app.zoom_to(117, 113, 5)
    time.sleep(1)
    app.snap("paste")
    app.close()


def drc():
    app = App("kicad", "t4-release", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [constraints, via, pad, paste, drc]
