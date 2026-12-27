#!/usr/bin/env python3
"""The handbook's KiCad screenshots, where its LaTeX looks for them (source/assets/kicad_tutorials, kicad_protocol).

    python3 handbook/figures.py <folder with the pictures of gui/run.sh>

Every one is KiCad 10.0.8's own window on a project of the tutorials. Nothing is painted over it: a
comparison puts two windows side by side. PNG with 256 colours, because pdflatex reads no WebP.
"""
import sys
from pathlib import Path

from PIL import Image

ASSETS = Path(__file__).resolve().parents[3] / "source" / "assets"
LIMIT = 150_000
#: The board alone, in the editor's window: what a comparison keeps.
CANVAS = (36, 102, 1292, 900)
#: figure → its picture(s): "tutorial/shot"; two go side by side
FIGURES: dict[str, tuple[str, ...]] = {
    **{f"kicad_tutorials/{n}": (f"handbook/{n}",) for n in (
        "hierarchy_root", "i2c_schematic", "i2c_esd_layout", "rf50_launch", "thermal_via_array", "usb_pair_routed", "adc_filter_layout", "gerbview_inspection",
        "v9_battery_schematic", "v9_battery_layout", "v9_i2c_distance_schematic", "v9_rs485_schematic", "v9_rs485_layout", "v9_adc_schematic_noise",
        "v9_integrated_hierarchy", "v9_integrated_layout")},
    **{f"kicad_tutorials/{n}": (f"handbook/{n}-a", f"handbook/{n}-b") for n in ("buck_revA_revB", "ground_return_comparison", "v9_adc_layout_comparison")},
    "kicad_tutorials/hierarchy_pins": ("first-schematic/sync",),
    "kicad_tutorials/rf50_geometry": ("rf-line/profile",),
    "kicad_tutorials/usb_tuning_profile": ("usb-pair/profile",),
    "kicad_tutorials/gerber_plot_dialog": ("gerber-release/plot",),
    "kicad_tutorials/custom_qfn_footprint": ("portable-library/footprint",),
    "kicad_tutorials/custom_library_tables": ("portable-library/symbol-table",),
    "kicad_tutorials/drc_custom_rule": ("drc-walkthrough/rules",),
    "kicad_tutorials/drc_violation": ("drc-walkthrough/drc-error-window",),
    "kicad_tutorials/ground_power_zones": ("gnd-return/filled",),
    "kicad_tutorials/stackup_physical": ("board-stackup/stackup",),
    "kicad_tutorials/v9_battery_drc": ("battery-charger/drc",),
    **{f"kicad_protocol/{n}": (f"handbook/{n}",) for n in ("manager", "schematic", "footprints", "placement", "routing")},
}


def main() -> None:
    shots = Path(sys.argv[1])
    for name, sources in FIGURES.items():
        parts = [Image.open(shots / f"{s}.png").convert("RGB") for s in sources]
        im = parts[0]
        if len(parts) == 2:
            a, b = (p.crop(CANVAS) for p in parts)
            im = Image.new("RGB", (a.width + b.width + 20, a.height), "white")
            im.paste(a, (0, 0))
            im.paste(b, (a.width + 20, 0))
        out = ASSETS / f"{name}.png"
        for colours in (256, 128, 64):
            im.quantize(colours, dither=Image.Dither.NONE).save(out, optimize=True)
            if out.stat().st_size <= LIMIT:
                break
        else:
            sys.exit(f"{name}: {out.stat().st_size} bytes")
        print(f"{name}: {im.width} x {im.height}, {out.stat().st_size // 1000} KB, {colours} colours")


if __name__ == "__main__":
    main()
