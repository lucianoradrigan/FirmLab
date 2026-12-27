"""KiCad's own windows for the laboratory «Serial-link routing» (gui/run.sh)."""
import time

import x11
from app import App


def classes():
    app = App("pcbnew", "r6-end", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def bom():
    """The BOM's Do Not Populate column, in the board that goes in the middle of the cable."""
    app = App("eeschema", "r7-middle", "kicad_sch")
    app.menu("Tools", "Generate Bill of Materials...")
    w = app.resize(app.dialog(), 1240, 640, 0, 60)
    x11.click(w.x + 453, w.y + 23)
    time.sleep(1)
    app.snap("bom", box=(410, 60, 1240, 560))
    app.close()


def drc():
    app = App("kicad", "r7-middle", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [classes, bom, drc]
