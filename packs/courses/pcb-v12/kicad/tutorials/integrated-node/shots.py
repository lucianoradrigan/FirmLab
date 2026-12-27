"""KiCad's own windows for «Integrated challenge: battery-powered sensor node with ADC and RS-485» (gui/run.sh)."""
import time

import x11
from app import App


def erc():
    app = App("eeschema", "c2-schematic", "kicad_sch")
    app.menu("Inspect", "Electrical Rules Checker")
    w = app.dialog()
    x11.click(w.x + w.w - 63, w.y + w.h - 24)
    time.sleep(3)
    x11.click(w.x + 76, w.y + w.h - 74)
    time.sleep(0.8)
    app.snap("erc", w)
    app.close()


def setup():
    app = App("pcbnew", "c3-placed", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()
    app = App("pcbnew", "c3-placed", "kicad_pcb")
    app.snap("stackup", app.board_setup("Physical Stackup"))
    app.close()


def drc():
    """From the project manager, so that DRC can also compare the board with its schematic."""
    app = App("kicad", "c4-routed", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


def viewer():
    app = App("pcbnew", "c4-routed", "kicad_pcb")
    app.menu("View", "3D Viewer")
    time.sleep(12)
    w = app.resize(app.dialog(), 1100, 720, 0, 0)
    time.sleep(3)
    app.snap("viewer", w)
    app.close()


SHOTS = [erc, setup, drc, viewer]
