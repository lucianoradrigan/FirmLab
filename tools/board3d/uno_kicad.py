"""Etapa 25.2: the Arduino UNO R3's official design (Eagle, CC BY-SA 4.0) → a KiCad board whose
footprints carry 3D models from KiCad's official library, ready for `kicad-cli pcb export step`.

Runs inside kicad/kicad:10.0.8-full (pcbnew), from tools/board3d/uno-oficial.sh:

    python3 uno_kicad.py fix   imported.kicad_pcb fixed.kicad_pcb
    python3 uno_kicad.py place fixed.kicad_pcb out.kicad_pcb report.json [usb_b.step]

`fix`: KiCad's Eagle importer leaves some drawings on a layer called "UNDEFINED", which pcbnew
refuses to load; they go to Cmts.User (comments, never exported).

`place`: every footprint of the design keeps its own pads (the design is not changed). For each
Eagle package the table below lists KiCad library footprints that could be the same part; the
script loads them, finds the quarter-turn rotation and the offset that put the library pads on the
design's pads (by pad name when the names agree, else by the nearest pad), keeps the candidate
with the smallest error and gives the design's footprint that candidate's 3D model with that
offset and rotation. Packages that have no model in KiCad's library (the USB-B receptacle) get a
model drawn by this project (`usb_b.py`), placed on the footprint's own drawing. Test points,
fiducials, solder jumpers and holes get no model. The report lists, per reference, the model, the
pad error in mm and the candidates tried.
"""
from __future__ import annotations

import json
import math
import re
import sys

LIB = "/usr/share/kicad/footprints"
MODELS = "${KICAD10_3DMODEL_DIR}"

# Eagle package → candidate KiCad footprints ("Library:Footprint"). The first that fits best wins.
CANDIDATES: dict[str, list[str]] = {
    "C0603-ROUND": ["Capacitor_SMD:C_0603_1608Metric"],
    "R0603-ROUND": ["Resistor_SMD:R_0603_1608Metric"],
    "CT_CN0603": ["Capacitor_SMD:C_0603_1608Metric"],
    "0805": ["Inductor_SMD:L_0805_2012Metric"],
    "CHIP-LED0805": ["LED_SMD:LED_0805_2012Metric"],
    "SMB": ["Diode_SMD:D_SMB"],
    "MINIMELF": ["Diode_SMD:D_MiniMELF"],
    "L1812": ["Resistor_SMD:R_1812_4532Metric"],
    "PANASONIC_D": ["Capacitor_SMD:CP_Elec_6.3x5.4", "Capacitor_SMD:CP_Elec_6.3x5.8", "Capacitor_SMD:CP_Elec_6.3x7.7"],
    "SOT-23": ["Package_TO_SOT_SMD:SOT-23"],
    "SOT23-DBV": ["Package_TO_SOT_SMD:SOT-23-5"],
    "SOT223": ["Package_TO_SOT_SMD:SOT-223-3_TabPin2"],
    "MLF32": ["Package_DFN_QFN:QFN-32-1EP_5x5mm_P0.5mm_EP3.45x3.45mm"],
    "MSOP08": ["Package_SO:MSOP-8_3x3mm_P0.65mm"],
    "CAY16": ["Resistor_SMD:R_Array_Convex_4x0603"],
    "QS": ["Crystal:Crystal_SMD_HC49-SD"],
    "RESONATOR": ["Crystal:Resonator_SMD_Murata_CSTxExxV-3Pin_3.0x1.1mm"],
    "TS42": [
        "Button_Switch_SMD:SW_SPST_TL3342",
        "Button_Switch_SMD:SW_SPST_PTS645Sx43SMTR92",
        "Button_Switch_SMD:SW_SPST_EVQP0",
        "Button_Switch_SMD:SW_Push_1P1T_NO_CK_KMR2",
        "Button_Switch_SMD:SW_SPST_TL3305A",
        "Button_Switch_SMD:SW_SPST_PTS810",
    ],
    "DIL28-3": ["Package_DIP:DIP-28_W7.62mm_Socket"],
    "1X06": ["Connector_PinSocket_2.54mm:PinSocket_1x06_P2.54mm_Vertical"],
    "1X08": ["Connector_PinSocket_2.54mm:PinSocket_1x08_P2.54mm_Vertical"],
    "1X10": ["Connector_PinSocket_2.54mm:PinSocket_1x10_P2.54mm_Vertical"],
    "2X03": ["Connector_PinHeader_2.54mm:PinHeader_2x03_P2.54mm_Vertical"],
    "POWERSUPPLY_DC-21MM": [
        "Connector_BarrelJack:BarrelJack_CUI_PJ-063AH_Horizontal",
        "Connector_BarrelJack:BarrelJack_Horizontal",
        "Connector_BarrelJack:BarrelJack_CUI_PJ-079BH_Horizontal",
        "Connector_BarrelJack:BarrelJack_GCT_DCJ200-10-A_Horizontal",
    ],
}
# Extra models stacked on a footprint's chosen one: the ATmega328P sits in its DIP-28 socket.
# The offset z (mm) lifts the chip onto the socket: the socket's top is 4.0 mm above the board
# (measured on its model), so the chip's body rests on it, as a socketed chip does.
EXTRA: dict[str, list[tuple[str, float]]] = {
    "DIL28-3": [("Package_DIP.3dshapes/DIP-28_W7.62mm.step", 4.0)],
}
# References the design marks "not mounted" (value "… NM") or that a real UNO R3 leaves empty.
NOT_MOUNTED = re.compile(r"\bNM\b|DNP")
# The ICSP header of the ATmega16U2 (ICSP1) is fitted on the boards Arduino sells.

ROT = (0, 90, 180, 270)


def rotate(p: tuple[float, float], deg: float) -> tuple[float, float]:
    """KiCad's RotatePoint for an angle counter-clockwise on screen (y down)."""
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    x, y = p
    return (x * c + y * s, -x * s + y * c)


def pads_local(fp) -> list[tuple[str, tuple[float, float]]]:
    import pcbnew

    out = []
    pos, rot = fp.GetPosition(), fp.GetOrientationDegrees()
    for pad in fp.Pads():
        p = pad.GetPosition()
        d = (pcbnew.ToMM(p.x - pos.x), pcbnew.ToMM(p.y - pos.y))
        out.append((pad.GetNumber(), rotate(d, -rot)))
    return out


def fit(design: list, library: list) -> tuple[float, float, tuple[float, float], str]:
    """Best (error mm, rotation, offset, how) putting the library pads on the design's pads."""
    best = (math.inf, 0.0, (0.0, 0.0), "")
    dnames = {n: p for n, p in design if n}
    lnames = {n: p for n, p in library if n}
    by_name = len(lnames) > 1 and set(lnames) <= set(dnames)
    # Names are tried first; the nearest-pad fit too, because Eagle and KiCad number some packages
    # differently (the SOT-223 tab is pin 4 in Eagle and pin 2 in KiCad's TabPin2).
    for r, named in [(r, n) for n in ((True, False) if by_name else (False,)) for r in ROT]:
        if named:
            pairs = [(dnames[n], rotate(p, r)) for n, p in lnames.items()]
            tx = sum(d[0] - l[0] for d, l in pairs) / len(pairs)
            ty = sum(d[1] - l[1] for d, l in pairs) / len(pairs)
            err = max(math.hypot(d[0] - l[0] - tx, d[1] - l[1] - ty) for d, l in pairs)
            how = "names"
        else:
            lib = [rotate(p, r) for _, p in library]
            des = [p for _, p in design]
            # Try every design pad as the image of the first library pad: robust for odd pad sets.
            err, tx, ty = math.inf, 0.0, 0.0
            for anchor in des:
                ox, oy = anchor[0] - lib[0][0], anchor[1] - lib[0][1]
                e = max(min(math.hypot(d[0] - l[0] - ox, d[1] - l[1] - oy) for d in des) for l in lib)
                if e < err:
                    err, tx, ty = e, ox, oy
            how = "nearest"
        if err < best[0]:
            best = (err, float(r), (tx, ty), how)
    return best


def library_model(lib: str, name: str):
    import pcbnew

    fp = pcbnew.FootprintLoad(f"{LIB}/{lib}.pretty", name)
    if fp is None:
        raise SystemExit(f"no footprint {lib}:{name} in {LIB}")
    models = list(fp.Models())
    return fp, (models[0].m_Filename if models else "")


def add_model(fp, path: str, offset: tuple[float, float, float], rot_z: float) -> None:
    import pcbnew

    m = pcbnew.FP_3DMODEL()
    m.m_Filename = path
    m.m_Offset = pcbnew.VECTOR3D(*offset)
    m.m_Rotation = pcbnew.VECTOR3D(0, 0, rot_z)
    m.m_Scale = pcbnew.VECTOR3D(1, 1, 1)
    fp.Models().push_back(m)


def drawing_box(fp) -> tuple[float, float, float, float]:
    """The footprint's own drawing (silk, fab, documentation), in its local frame."""
    import pcbnew

    xs, ys = [], []
    pos, rot = fp.GetPosition(), fp.GetOrientationDegrees()
    for item in fp.GraphicalItems():
        if item.GetClass() == "PCB_TEXT":
            continue
        b = item.GetBoundingBox()
        for x, y in ((b.GetLeft(), b.GetTop()), (b.GetRight(), b.GetBottom())):
            p = rotate((pcbnew.ToMM(x - pos.x), pcbnew.ToMM(y - pos.y)), -rot)
            xs.append(p[0])
            ys.append(p[1])
    return min(xs), min(ys), max(xs), max(ys)


def fix(src: str, out: str) -> None:
    text = open(src, encoding="utf-8").read()
    text = text.replace('(layer "UNDEFINED")', '(layer "Cmts.User")').replace('(layers "UNDEFINED")', '(layers "Cmts.User")')
    open(out, "w", encoding="utf-8").write(text)


def place(src: str, out: str, report_path: str, usb_b: str = "") -> None:
    import pcbnew

    board = pcbnew.LoadBoard(src)
    report = {}
    for fp in sorted(board.GetFootprints(), key=lambda f: f.GetReference()):
        ref, pkg = fp.GetReference(), fp.GetFPID().GetLibItemName().wx_str()
        fp.Models().clear()
        pos = fp.GetPosition()
        # Where the footprint sits in the exported STEP (mm, y up): uno_step.py names the STEP's
        # solids after the nearest footprint.
        entry = {"package": pkg, "value": fp.GetValue(), "at": [round(pcbnew.ToMM(pos.x), 3), round(-pcbnew.ToMM(pos.y), 3)]}
        if NOT_MOUNTED.search(fp.GetValue()):
            entry["model"] = None
            entry["why"] = "not mounted"
        elif pkg in CANDIDATES:
            design = pads_local(fp)
            tried = []
            for cand in CANDIDATES[pkg]:
                lib, name = cand.split(":")
                libfp, model = library_model(lib, name)
                err, r, (tx, ty), how = fit(design, pads_local(libfp))
                tried.append({"footprint": cand, "error_mm": round(err, 3), "rotation": r, "offset": [round(tx, 3), round(ty, 3)], "by": how, "model": model})
            pick = min(tried, key=lambda t: t["error_mm"])
            # KiCad's model offset is in mm with y up (the footprint's y is down), and its rotation
            # turns the other way round from rotate() (checked on the render: the 1×N sockets).
            spin = (-pick["rotation"]) % 360
            add_model(fp, pick["model"], (pick["offset"][0], -pick["offset"][1], 0.0), spin)
            for extra, dz in EXTRA.get(pkg, []):
                add_model(fp, f"{MODELS}/{extra}", (pick["offset"][0], -pick["offset"][1], dz), spin)
            entry.update(model=pick["model"], footprint=pick["footprint"], error_mm=pick["error_mm"], tried=tried)
        elif pkg == "PN61729" and usb_b:
            x0, y0, x1, y1 = drawing_box(fp)
            entry["drawing_mm"] = [round(v, 3) for v in (x0, y0, x1, y1)]
            # usb_b.step is centred on its footprint drawing, opening towards −x of the drawing.
            add_model(fp, usb_b, ((x0 + x1) / 2, -(y0 + y1) / 2, 0.0), 0.0)
            entry["model"] = usb_b
        else:
            entry["model"] = None
            entry["why"] = "no 3D part (test point, fiducial, jumper, hole or frame)"
        report[ref] = entry
    board.Save(out)
    json.dump(report, open(report_path, "w", encoding="utf-8"), indent=1)
    bad = {r: e["error_mm"] for r, e in report.items() if e.get("error_mm", 0) > 0.3}
    print(f"placed {sum(1 for e in report.values() if e.get('model'))} models; pad error > 0.3 mm: {bad or 'none'}")


if __name__ == "__main__":
    cmd, *args = sys.argv[1:]
    {"fix": fix, "place": place}[cmd](*args)
