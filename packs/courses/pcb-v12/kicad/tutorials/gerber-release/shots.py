"""KiCad's own windows for «verified Gerber, drill and assembly release» (gui/run.sh)."""
import time

import x11
from app import App


def page():
    app = App("pcbnew", "g1-checked", "kicad_pcb")
    app.menu("File", "Page Settings...")
    w = app.dialog()
    app.snap("page", box=(w.x + 245, w.y, w.x + w.w, w.y + 265))
    app.close()


def plot():
    app = App("pcbnew", "g1-checked", "kicad_pcb")
    app.menu("File", "Plot...")
    w = app.dialog()
    x11.click(w.x + 560, w.y + 66)
    x11.key("Control+a")
    x11.write("release/RevA/gerber")
    x11.click(w.x + 26, w.y + 298)  # B.Paste: nothing is soldered there
    x11.click(w.x + 426, w.y + 174)  # silkscreen off the pads
    app.snap("plot", w)
    x11.click(w.x + 775, w.y + 744)
    time.sleep(3)
    app.snap("drill", x11.windows()[-1])
    app.close()


def position():
    app = App("pcbnew", "g1-checked", "kicad_pcb")
    app.menu("File")
    x11.click(80, 290)
    time.sleep(0.6)
    x11.key("Right")
    time.sleep(1)
    for _ in range(4):
        x11.key("Down")
    x11.key("Return")
    w = app.dialog()
    x11.click(w.x + 300, w.y + 61)
    x11.write("release/RevA/assembly")
    x11.click(w.x + 22, w.y + 181)
    app.snap("position", w)
    app.close()


def viewer():
    app = App("pcbnew", "g1-checked", "kicad_pcb")
    app.menu("View", "3D Viewer")
    time.sleep(12)
    w = app.resize(app.dialog(), 1100, 720, 0, 0)
    time.sleep(3)
    app.snap("viewer", w)
    app.close()


def drc():
    """From the project manager, so that DRC can also compare the board with its schematic."""
    app = App("kicad", "g1-checked", "kicad_pro")
    app.editor("pcbnew", 176)
    app.menu("Inspect", "Design Rules Checker")
    w = app.resize(app.dialog(), 890, 515, 175, 140)
    x11.click(w.x + 435, w.y + 25)
    x11.click(w.x + w.w - 63, w.y + w.h - 45)
    time.sleep(4)
    x11.focus(w.id)
    time.sleep(1)
    app.snap("drc", w)
    app.close()


def bom():
    app = App("eeschema", "g1-checked", "kicad_sch")
    app.menu("Tools", "Generate Bill of Materials...")
    w = app.resize(app.dialog(), 1240, 640, 0, 60)
    for y in (111, 211, 261, 286, 311, 336):
        x11.click(w.x + 287, w.y + y)
    x11.click(w.x + 453, w.y + 23)
    time.sleep(1)
    app.snap("bom", box=(410, 60, 1366, 625))
    app.snap("bom-fields", box=(0, 60, 400, 290))
    app.close()


def gerbview():
    for name, files in (("gerbview", ("F_Cu.gbr", "Edge_Cuts.gbr", "PTH.drl")), ("gerbview-mask", ("F_Cu.gbr", "Edge_Cuts.gbr", "F_Mask.gbr"))):
        app = App("gerbview", "g2-release", "", files=[f"release/RevA/gerber/g2-release-{n}" for n in files])
        app.snap(name)
        app.close()


SHOTS = [page, drc, viewer, plot, position, bom, gerbview]
