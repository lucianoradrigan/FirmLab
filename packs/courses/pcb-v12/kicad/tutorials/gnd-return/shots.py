"""KiCad's own windows for «GND reference, power zones, and return paths» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (100, 100, 162, 145)
IN1, IN2 = 4, 6
#: The layer on show, with the edge of the board: F.Cu is 0, B.Cu 2, In1.Cu 4, In2.Cu 6.
SEE = {IN1: "00000000_00000000_00000000_02000011", IN2: "00000000_00000000_00000000_02000041"}


def zone():
    app = App("pcbnew", "c0-placed", "kicad_pcb", active=IN1, layers=SEE[IN1])
    app.fit(OUTLINE)
    app.snap("layer")
    app.menu("Place", "Draw Filled Zones")
    x11.click(*app.at(100.5, 100.5))
    w = app.dialog()
    x11.click(w.x + 400, w.y + 59)
    x11.write("GND_PLANE")
    x11.click(w.x + 714, w.y + 97)
    time.sleep(1)
    x11.write("GND")
    time.sleep(0.5)
    x11.key("Return")
    time.sleep(0.8)
    for y, value in ((175, "0.25"), (309, "0.3"), (348, "0.3")):
        x11.click(w.x + 350, w.y + y)
        x11.key("Control+a")
        x11.write(value)
    app.snap("zone", w)
    app.close()


def filled():
    app = App("pcbnew", "c1-gnd", "kicad_pcb", active=IN1, layers=SEE[IN1])
    app.fit(OUTLINE)
    app.snap("filled")
    app.close()


def routing():
    """The router at work: SDA from R4 to the sensor, with X."""
    app = App("pcbnew", "c2-supply", "kicad_pcb")
    app.fit(OUTLINE)
    x11.move(*app.at(118, 132.7))
    x11.key("x")
    x11.click(*app.at(118, 132.7))
    x11.move(*app.at(135, 137.8))
    time.sleep(1)
    app.snap("routing")
    app.close()


def drc():
    app = App("pcbnew", "c6-release", "kicad_pcb")
    app.menu("Inspect", "Design Rules Checker")
    w = app.dialog()
    w = app.resize(w, 890, 515, 175, 140)
    x11.click(w.x + w.w - 63, w.y + w.h - 45)
    time.sleep(3)
    x11.focus(w.id)
    time.sleep(1)
    app.snap("drc", w)
    app.close()


SHOTS = [zone, filled, routing, drc]
