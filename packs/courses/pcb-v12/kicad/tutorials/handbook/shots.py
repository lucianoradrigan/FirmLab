"""KiCad's own windows for the figures of the handbook (gui/run.sh handbook), from the states of the sixteen tutorials.

figures.py puts them, with the dialogs the tutorials already photograph, where the LaTeX expects them.
"""
import time

import x11
from app import App

BIG = (1580, 960)
NODE = (100, 100, 162, 145)


#: F.Cu, In1.Cu and the edge: a signal and the plane under it.
GROUND = "00000000_00000000_00000000_02000011"


def schematic(name: str, state: str, sheet: int = 0) -> None:
    app = App("eeschema", state, "kicad_sch", size=BIG)
    if sheet:
        app.sheet(sheet)
    x11.move(900, 600)
    x11.key("Control+Home")  # the objects, not the whole page
    time.sleep(1.2)
    app.snap(name)
    app.close()


def board(name: str, state: str, outline, at=None, clicks: int = 0, **more) -> None:
    app = App("pcbnew", state, "kicad_pcb", size=BIG, **more)
    app.fit(outline)
    if at:
        app.zoom_to(*at, clicks)
        time.sleep(1)
    app.snap(name)
    app.close()


def schematics():
    schematic("hierarchy_root", "first-schematic/a6-sensors")
    schematic("i2c_schematic", "i2c-front-end/i5-release")
    schematic("v9_battery_schematic", "battery-charger/b5-notes", 1)
    schematic("v9_i2c_distance_schematic", "serial-links/r4-cable", 1)
    schematic("v9_rs485_schematic", "serial-links/r4-cable", 3)
    schematic("v9_adc_schematic_noise", "adc-noise/n1-notes")
    schematic("v9_integrated_hierarchy", "integrated-node/c2-schematic")


def boards():
    board("rf50_launch", "rf-line/r5-release", (100, 100, 130, 118))
    board("thermal_via_array", "thermal-vias/t4-release", (100, 100, 140, 125))
    board("usb_pair_routed", "usb-pair/u4-release", (100, 100, 140, 125))
    board("adc_filter_layout", "adc-filter/f3-routed", (100, 100, 142, 120))
    board("i2c_esd_layout", "i2c-front-end/i5-release", (100, 100, 136, 124))
    board("v9_battery_layout", "battery-charger/b8-rev-b", (100, 100, 152, 124))
    board("v9_rs485_layout", "serial-links/r6-end", (100, 100, 152, 138))
    board("v9_integrated_layout", "integrated-node/c4-routed", (100, 100, 186, 152))


def pairs():
    for name, a, b, outline in (("buck_revA_revB", "buck-layout/k1-rev-a", "buck-layout/k5-rev-b", (100, 100, 150, 130)),
                                ("v9_adc_layout_comparison", "adc-noise/n2-rev-a", "adc-noise/n4-rev-b", (100, 100, 150, 130)),
                                ("ground_return_comparison", "gnd-return/c5-cut", "gnd-return/c6-release", NODE)):
        for side, state in (("a", a), ("b", b)):
            board(f"{name}-{side}", state, outline, **({"active": 4, "layers": GROUND} if outline is NODE else {}))


def node():
    """Telemetry_Node, from an empty project to the routed board: Appendix H."""
    app = App("kicad", "gerber-release/g1-checked", "kicad_pro", size=(1100, 640), project="Telemetry_Node")
    app.snap("manager")
    app.close()
    app = App("eeschema", "gerber-release/g1-checked", "kicad_sch", size=BIG, project="Telemetry_Node")
    app.sheet(2)
    x11.key("Control+Home")
    time.sleep(1.2)
    app.snap("schematic")
    app.menu("Tools", "Assign Footprints...")
    time.sleep(8)  # it reads every footprint library first
    app.snap("footprints", app.resize(app.dialog(), 1400, 760, 20, 60))
    app.close()
    app = App("pcbnew", "gnd-return/c0-placed", "kicad_pcb", size=BIG, project="Telemetry_Node")
    app.fit(NODE)
    app.snap("placement")
    app.close()
    app = App("pcbnew", "gerber-release/g0-unfilled", "kicad_pcb", size=BIG, project="Telemetry_Node")
    app.fit(NODE)
    app.snap("routing")
    app.close()


def gerbview():
    app = App("gerbview", "gerber-release/g2-release", "", size=BIG, files=[f"release/RevA/gerber/g2-release-{n}" for n in ("F_Cu.gbr", "F_Mask.gbr", "Edge_Cuts.gbr", "PTH.drl")])
    app.snap("gerbview_inspection")
    app.close()


SHOTS = [schematics, boards, pairs, node, gerbview]
