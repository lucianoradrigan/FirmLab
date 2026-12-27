"""KiCad's own windows for «ADC filter, reference return, and noise-aware placement» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (100, 102, 142, 122)


def ground():
    """The GND net lit up: the return of the sensor, of the filter and of the reference."""
    app = App("pcbnew", "f3-routed", "kicad_pcb")
    app.fit(OUTLINE)
    x11.move(*app.at(131, 119))
    time.sleep(0.5)
    x11.key("grave")
    time.sleep(1.5)
    app.snap("ground")
    app.close()


def drc():
    app = App("kicad", "f3-routed", "kicad_pro")
    app.editor("pcbnew", 176)
    app.drc("drc")
    app.close()


SHOTS = [ground, drc]
