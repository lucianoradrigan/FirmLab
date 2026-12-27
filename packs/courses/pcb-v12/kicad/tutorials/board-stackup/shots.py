"""KiCad's own windows for «make the physical stackup explicit» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (100, 100, 162, 145)


def setup():
    """Board Setup: each page as it is before and after its step."""
    for state, page, name in (("b0-two-layers", "Board Editor Layers", "layers-before"), ("b1-four-layers", "Board Editor Layers", "layers"),
                              ("b0-two-layers", "Physical Stackup", "count-before"), ("b1-four-layers", "Physical Stackup", "count"), ("b2-stackup", "Physical Stackup", "stackup"),
                              ("b2-stackup", "Constraints", "minimums-before"), ("b3-minimums", "Constraints", "minimums"),
                              ("b3-minimums", "Net Classes", "classes-before"), ("b4-classes", "Net Classes", "classes")):
        app = App("pcbnew", state, "kicad_pcb")
        w = app.board_setup(page, 1100)
        if page == "Net Classes":
            x11.click(w.x + 250, w.y + (68 if "before" in name else 126))
        app.snap(name, w)
        app.close()


def table():
    """Place > Add Stackup Table: KiCad draws its own table from what was entered."""
    app = App("pcbnew", "b6-notes", "kicad_pcb", layers="00000000_00000000_00000000_02020021", active=17)
    app.fit(OUTLINE)
    here = app.zoom_to(131, 122, -5)
    app.menu("Place", "Add Stackup Table")
    time.sleep(1)
    x11.click(130, here[1] + 150)
    x11.key("Escape")
    x11.key("Escape")
    time.sleep(0.5)
    x11.wheel(330, here[1] + 230, 2)
    x11.move(330, 330)
    app.snap("table", box=(205, 300, 955, 740))
    app.close()


def drc():
    for state, name in (("b4-classes", "drc-no-edge"), ("b5-outline", "drc-edge")):
        app = App("pcbnew", state, "kicad_pcb")
        app.menu("Inspect", "Design Rules Checker")
        w = app.dialog()
        w = app.resize(w, 890, 515, 175, 140)
        x11.click(w.x + w.w - 63, w.y + w.h - 45)
        time.sleep(3)
        x11.focus(w.id)
        time.sleep(1)
        app.snap(name, w)
        app.close()


SHOTS = [setup, table, drc]
