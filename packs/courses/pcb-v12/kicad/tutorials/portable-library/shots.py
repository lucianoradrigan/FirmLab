"""KiCad's own windows for «Portable symbol, footprint and project library» (gui/run.sh)."""
import time

import x11
from app import WORK, App

SYMBOLS, FOOTPRINTS = 118, 234  # the editors' rows in the project manager


def _new_library(app: App, name: str, file: str) -> None:
    """File > New Library… with its name and the project's table."""
    x11.click(18, 13)
    time.sleep(0.8)
    x11.click(75, 37)
    w = app.resize(app.dialog(), 900, 400)
    x11.click(w.x + 130, w.y + 27)
    x11.key("Control+a")
    x11.write(file)
    x11.click(w.x + 303, w.y + w.h - 70)
    time.sleep(1)
    app.snap(name, w)


def symbol_new():
    app = App("kicad", "l0-library", "kicad_pro")
    app.editor("eeschema", SYMBOLS)
    (WORK / "Node_Custom.kicad_sym").unlink()  # as it is before it exists
    _new_library(app, "symbol-new", "Node_Custom.kicad_sym")
    app.close()


def symbol_edit():
    app = App("kicad", "l1-symbol", "kicad_pro")
    app.editor("eeschema", SYMBOLS)
    x11.click(90, 97)
    x11.write("PCF8574RGT")
    time.sleep(2)
    x11.click(90, 175, times=2)
    time.sleep(2)
    x11.wheel(760, 400, -1)
    app.snap("symbol")
    x11.click(59, 13)
    time.sleep(0.8)
    x11.click(100, 342)
    app.snap("pins", app.resize(app.dialog(), 1000, 680))
    x11.key("Escape")
    time.sleep(1)
    x11.click(288, 13)
    time.sleep(0.8)
    x11.click(360, 62)
    w = app.resize(app.dialog(), 1000, 500)
    x11.click(w.x + 235, w.y + 25)
    time.sleep(1)
    app.snap("symbol-table", w)
    app.close()


def footprint_new():
    app = App("kicad", "l1-symbol", "kicad_pro")
    app.editor("pcbnew", FOOTPRINTS)
    _new_library(app, "footprint-new", "Node_Custom.pretty")
    app.close()


def _footprint(state: str) -> App:
    app = App("kicad", state, "kicad_pro")
    app.editor("pcbnew", FOOTPRINTS)
    x11.click(130, 97)
    x11.write("RGT0016C")
    time.sleep(2)
    x11.click(100, 175, times=2)
    time.sleep(3)
    return app


CANVAS = (598, 62, 1018, 738)


def pads():
    app = _footprint("l2-pads")
    app.snap("pads", box=CANVAS)
    x11.click(688, 339)
    time.sleep(1)
    x11.key("e")
    w = app.dialog()
    app.snap("pad", box=(w.x, w.y, w.x + 700, w.y + 560))
    app.close()


def footprint():
    app = _footprint("l3-footprint")
    app.snap("footprint", box=CANVAS)
    x11.click(810, 440)
    time.sleep(1)
    x11.click(903, 454)  # «Pad 17 on F.Cu», and not its paste
    time.sleep(1)
    x11.key("e")
    w = app.dialog()
    app.snap("epad", box=(w.x, w.y, w.x + 700, w.y + 560))
    app.close()


def properties():
    app = App("eeschema", "l4-assigned", "kicad_sch")
    x11.move(770, 700)
    x11.key("Home")
    time.sleep(1.5)
    x11.click(623, 327)
    time.sleep(1)
    x11.key("e")
    app.snap("properties", app.dialog())
    app.close()


def compare():
    app = App("kicad", "l6-library-moved", "kicad_pro")
    app.editor("pcbnew", 176)
    app.fit((100, 100, 126, 124))
    x11.click(*app.at(111.05, 110.65))
    time.sleep(1)
    app.menu("Inspect")
    time.sleep(0.8)
    x11.click(330, 264)
    app.snap("compare", app.dialog())
    app.close()


SHOTS = [symbol_new, symbol_edit, footprint_new, pads, footprint, properties, compare]
