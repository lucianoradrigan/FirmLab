"""KiCad's own windows for «enforce a real rule and test that DRC catches it» (gui/run.sh)."""
import time

import x11
from app import App

OUTLINE = (95, 100, 151, 163)
STUB = (106.05, 153.4)  # C1's supply stub: from its pad up to the via


def setup():
    """Board Setup: each page as it is before and after its step."""
    for state, page, name in (("p0-start", "Constraints", "minimums-before"), ("p1-minimums", "Constraints", "minimums"),
                              ("p1-minimums", "Net Classes", "classes-before"), ("p2-power-class", "Net Classes", "classes"),
                              ("p3-power-width", "Net Classes", "width"), ("p3-power-width", "Custom Rules", "rules-before"),
                              ("p4-custom-rule", "Custom Rules", "rules"), ("p4-custom-rule", "Violation Severity", "severity")):
        app = App("pcbnew", state, "kicad_pcb")
        w = app.board_setup(page, 1100 if page == "Constraints" else 1000)
        if page == "Net Classes":
            # KiCad greys the row it has selected: select the last one, so Power reads well.
            x11.click(w.x + 850, w.y + (68 if "before" in name else 97))
        app.snap(name, w)
        app.close()


def syntax():
    """Custom Rules, with one bracket missing: what Check Rule Syntax answers."""
    app = App("pcbnew", "p4-custom-rule", "kicad_pcb")
    w = app.board_setup("Custom Rules")
    x11.click(w.x + 700, w.y + 107)
    x11.key("End")
    x11.key("BackSpace")
    x11.click(w.x + 235, w.y + 480)
    time.sleep(1)
    app.snap("syntax-before", w)
    app.close()


def edit():
    """Select C1's stub, press E, and give it 0.25 mm."""
    app = App("pcbnew", "p4-custom-rule", "kicad_pcb")
    app.fit(OUTLINE)
    here = app.zoom_to(*STUB, 9)
    aside = (here[0] + 230, here[1] - 60)
    x11.move(*aside)
    app.snap("legal")
    app.record("thin")
    time.sleep(1.5)
    x11.click(*here, seconds=1.2)
    time.sleep(1.5)
    x11.key("e")
    w = app.dialog()
    app.snap("properties-before", w)
    time.sleep(1.5)
    x11.write("0.25", 0.3)
    time.sleep(1)
    app.snap("properties", w)
    x11.click(w.x + w.w - 50, w.y + w.h - 19, seconds=1)
    time.sleep(1)
    x11.move(*aside, seconds=1)
    time.sleep(2)
    app.stop()
    app.snap("thin-segment")
    app.close()


def _run(app, name, record=None):
    if record:
        app.record(record)
        time.sleep(1)
    x11.click(988, 43, seconds=1.0 if record else 0)
    w = app.dialog()
    # Under the segment, wide enough for the whole message.
    w = app.resize(w, 890, 515, 330, 435)
    if name == "drc-error":
        x11.click(w.x + w.w - 22, w.y + 22)
        time.sleep(0.8)
        app.snap("drc-options", box=(330, 435, 1590, 950))
        x11.key("Escape")
        time.sleep(0.5)
    x11.click(w.x + w.w - 63, w.y + w.h - 45, seconds=1.0 if record else 0)
    time.sleep(3)
    x11.focus(w.id)  # KiCad brings the board forward to show the marker
    x11.move(w.x + 250, w.y + w.h - 78, seconds=0.6 if record else 0)
    time.sleep(1.5)
    app.snap(name, w)
    app.snap(name + "-window")
    if record:
        time.sleep(2)
        app.stop()


def drc():
    """Inspect > Design Rules Checker on the broken copy, and again once repaired."""
    app = App("pcbnew", "p5-thin-segment", "kicad_pcb", size=(1240, 960))
    app.fit(OUTLINE)
    here = app.zoom_to(STUB[0] + 3, STUB[1] + 6, 8)
    x11.move(here[0] - 350, here[1] + 200)
    _run(app, "drc-error", "run-drc")
    app.close()
    app = App("pcbnew", "p6-repaired", "kicad_pcb", size=(1240, 960))
    app.fit(OUTLINE)
    here = app.zoom_to(STUB[0] + 3, STUB[1] + 6, 8)
    x11.move(here[0] - 350, here[1] + 200)
    _run(app, "drc-clean")
    app.close()


SHOTS = [setup, syntax, edit, drc]
