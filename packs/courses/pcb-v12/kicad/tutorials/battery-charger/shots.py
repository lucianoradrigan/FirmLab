"""KiCad's own windows for the laboratory «MCP73831 charger, 3.3 V LDO and disconnect» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (100, 100, 152, 124)


def new_sheet():
    app = App("eeschema", "b0-sheet", "kicad_sch")
    app.snap("sheet")
    app.close()


def erc():
    app = App("eeschema", "b5-notes", "kicad_sch")
    app.menu("Inspect", "Electrical Rules Checker")
    w = app.dialog()
    x11.click(w.x + w.w - 63, w.y + w.h - 24)
    time.sleep(2.5)
    x11.click(w.x + 76, w.y + w.h - 74)
    time.sleep(0.8)
    app.snap("erc", w)
    app.close()


def assign():
    app = App("eeschema", "b5-notes", "kicad_sch")
    app.menu("Tools", "Assign Footprints...")
    time.sleep(8)
    app.snap("assign")
    app.close()


def classes():
    app = App("pcbnew", "b8-rev-b", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def drc():
    app = App("kicad", "b8-rev-b", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [new_sheet, erc, assign, classes, drc]
