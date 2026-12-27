"""KiCad's own windows for «Compare two buck-converter layouts» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (100, 98, 150, 128)


def setup():
    app = App("pcbnew", "k5-rev-b", "kicad_pcb")
    app.snap("stackup", app.board_setup("Physical Stackup"))
    app.close()
    app = App("pcbnew", "k5-rev-b", "kicad_pcb")
    app.snap("classes", app.board_setup("Net Classes"))
    app.close()


def switch():
    """The SW net lit up (the ` key) in both boards."""
    for state, name, at in (("k1-rev-a", "sw-a", (130.9, 118)), ("k5-rev-b", "sw-b", (123.1, 104))):
        app = App("pcbnew", state, "kicad_pcb")
        app.fit(OUTLINE)
        x11.move(*app.at(*at))
        time.sleep(0.5)
        x11.key("grave")
        time.sleep(1.5)
        app.snap(name)
        app.close()


def drc():
    app = App("kicad", "k5-rev-b", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [setup, switch, drc]
