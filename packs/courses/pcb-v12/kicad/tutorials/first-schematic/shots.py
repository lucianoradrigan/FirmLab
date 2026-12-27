"""KiCad's own windows for «a hierarchical sensor-node schematic» (gui/run.sh)."""
import time

import x11
from app import App

CANVAS = (770, 560)


def _open(state: str) -> App:
    app = App("eeschema", state, "kicad_sch")
    x11.move(*CANVAS)
    x11.key("Home")
    time.sleep(1.2)
    return app


def project():
    app = _open("a0-project")
    app.snap("empty")
    app.close()
    app = _open("a6-sensors")
    app.snap("hierarchy")
    app.close()


def sheet():
    app = _open("a1-three-sheets")
    x11.click(490, 330)
    x11.key("e")
    w = app.dialog()
    app.snap("sheet-properties", w)
    app.close()


def label():
    app = _open("a2-power")
    app.sheet(1)
    x11.key("h")
    w = app.dialog()
    x11.write("VIN")
    x11.click(w.x + 18, w.y + 310)
    time.sleep(0.5)
    app.snap("label", w)
    app.close()


def sync():
    app = _open("a3-labels")
    app.menu("Place", "Sync All Sheet Pins...")
    w = app.dialog()
    x11.click(w.x + 330, w.y + 102)
    x11.click(w.x + 330, w.y + 150, hold="Shift_L")
    app.snap("sync", w)
    app.close()


def erc():
    for state, name in (("a4-sheet-pins", "erc-pending"), ("a6-sensors", "erc-clean")):
        app = _open(state)
        app.menu("Inspect", "Electrical Rules Checker")
        w = app.dialog()
        x11.click(w.x + w.w - 63, w.y + w.h - 24)
        time.sleep(2.5)
        x11.click(w.x + 76, w.y + w.h - 74)
        time.sleep(0.8)
        app.snap(name, w)
        app.close()


def update():
    """F8 only works from the project manager. The first time KiCad offers to create the board."""
    app = App("kicad", "a6-sensors", "kicad_pro")
    app.editor("eeschema", 60)
    x11.key("F8")
    time.sleep(8)
    ask = next(w for w in x11.windows() if w.name == "Confirmation")
    x11.click(ask.x + ask.w // 4, ask.y + ask.h - 18)
    time.sleep(8)
    app.snap("update-pcb", app.dialog())
    app.close()
    app = App("pcbnew", "a7-board", "kicad_pcb")
    app.snap("placed")
    app.close()


SHOTS = [project, sheet, label, sync, erc, update]
