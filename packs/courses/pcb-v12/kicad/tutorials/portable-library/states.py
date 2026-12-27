"""The states of «Portable symbol, footprint and project library»: an I2C port expander in a 3 × 3 mm QFN.

The part is Texas Instruments' PCF8574RGTR. Its pins come from table 4-1 of its data sheet (SCPS068K) and
its land pattern from drawing RGT0016C (4222419/E). The symbol and the footprint are ours, written here
from those numbers, in a library that lives inside the project. A teaching design: nobody has built it.
"""
from kit import Design, Part, Sheet, netlist, sheets
from stepkit import State

NAME = "PCF8574RGT"
FP = "VQFN-16_RGT0016C"
LIB = "Node_Custom"
TABLE = '({kind}_lib_table\n\t(version 7)\n\t(lib (name "Node_Custom") (type "KiCad") (uri "${{KIPRJMOD}}/Node_Custom.{ext}") (options "") (descr "Parts of this project"))\n)\n'
SHEET = "https://www.ti.com/lit/ds/symlink/pcf8574.pdf"

#: Table 4-1, column RGT: number → (name, KiCad type, side, row)
PINS = {
    "1": ("VCC", "power_in", "T", 0), "9": ("GND", "power_in", "B", 0), "17": ("EP", "passive", "B", 1),
    "16": ("SDA", "bidirectional", "L", 0), "15": ("SCL", "input", "L", 1), "14": ("~{INT}", "open_collector", "L", 2),
    "2": ("A0", "input", "L", 4), "3": ("A1", "input", "L", 5), "4": ("A2", "input", "L", 6),
    **{str(n): (f"P{i}", "bidirectional", "R", i) for i, n in enumerate((5, 6, 7, 8, 10, 11, 12, 13))},
}


def _eff(size: float = 1.27, more: str = "") -> str:
    return f"(effects (font (size {size} {size})){more})"


def symbol_library(filled: bool = True, linked: bool = True) -> str:
    head = '(kicad_symbol_lib\n\t(version 20251024)\n\t(generator "firmlab-kit")\n\t(generator_version "10.0")\n'
    if not filled:
        return head + ")\n"
    pins = []
    for n, (name, kind, side, row) in PINS.items():
        x, y, turn = {"L": (-12.7, 7.62 - 2.54 * row, 0), "R": (12.7, 8.89 - 2.54 * row, 180), "T": (0, 15.24, 270), "B": (2.54 * row, -15.24, 90)}[side]
        pins.append(f'\t\t\t(pin {kind} line (at {x:g} {y:g} {turn}) (length 2.54) (name "{name}" {_eff()}) (number "{n}" {_eff()}))\n')
    fields = [("Reference", "U", (-10.16, 13.97), ""), ("Value", NAME, (2.54, 13.97), ""), ("Footprint", f"{LIB}:{FP}" if linked else "", (0, -19), " (hide yes)"),
              ("Datasheet", SHEET, (0, -21.5), " (hide yes)"), ("Description", "8-bit I/O expander, I2C, 2.5 to 6 V, VQFN-16 3x3 mm (SCPS068K)", (0, -24), " (hide yes)"),
              ("ki_keywords", "I2C GPIO expander", (0, -26.5), " (hide yes)")]
    props = "".join(f'\t\t(property "{k}" "{v}" (at {x:g} {y:g} 0){hide} {_eff(1.27, "" if hide else " (justify left)")})\n' for k, v, (x, y), hide in fields)
    return (head + f'\t(symbol "{NAME}"\n\t\t(exclude_from_sim no)\n\t\t(in_bom yes)\n\t\t(on_board yes)\n' + props
            + f'\t\t(symbol "{NAME}_0_1"\n\t\t\t(rectangle (start -10.16 12.7) (end 10.16 -12.7) (stroke (width 0.254) (type default)) (fill (type background)))\n\t\t)\n'
            + f'\t\t(symbol "{NAME}_1_1"\n' + "".join(pins) + "\t\t)\n\t)\n)\n")


def _line(a, b, layer: str, width: float) -> str:
    return f'\t(fp_line (start {a[0]:g} {a[1]:g}) (end {b[0]:g} {b[1]:g}) (stroke (width {width}) (type solid)) (layer "{layer}"))\n'


def footprint(whole: bool = True, pad_length: float = 0.6) -> str:
    """RGT0016C: sixteen 0.6 × 0.24 mm pads on a 2.8 mm square, pitch 0.5; a 1.68 mm pad in the middle with 1.55 mm of paste."""
    out = [f'(footprint "{FP}"\n\t(version 20260206)\n\t(generator "firmlab-kit")\n\t(layer "F.Cu")\n',
           '\t(descr "VQFN-16 3x3 mm, pitch 0.5 mm. Texas Instruments RGT0016C, drawing 4222419/E")\n\t(tags "QFN RGT0016C")\n',
           f'\t(property "Reference" "REF**" (at 0 -2.9 0) (layer "F.SilkS") {_eff(1, "").replace("(size 1 1)", "(size 1 1) (thickness 0.15)")})\n',
           f'\t(property "Value" "{FP}" (at 0 3.1 0) (layer "F.Fab") {_eff(0.5, "").replace("(size 0.5 0.5)", "(size 0.5 0.5) (thickness 0.08)")})\n', "\t(attr smd)\n"]
    grow = (pad_length - 0.6) / 2
    for i in range(16):
        side, k = divmod(i, 4)
        d = -0.75 + 0.5 * k
        x, y = {0: (-1.4 - grow, d), 1: (d, 1.4 + grow), 2: (1.4 + grow, -d), 3: (-d, -1.4 - grow)}[side]
        w, h = (pad_length, 0.24) if side % 2 == 0 else (0.24, pad_length)
        out.append(f'\t(pad "{i + 1}" smd roundrect (at {x:g} {y:g}) (size {w:g} {h:g}) (layers "F.Cu" "F.Mask" "F.Paste") (roundrect_rratio 0.208))\n')
    if whole:
        out.append('\t(pad "17" smd rect (at 0 0) (size 1.68 1.68) (property pad_prop_heatsink) (layers "F.Cu" "F.Mask"))\n')
        out.append('\t(pad "" smd rect (at 0 0) (size 1.55 1.55) (layers "F.Paste"))\n')
        box = [(-0.75, -1.5), (1.5, -1.5), (1.5, 1.5), (-1.5, 1.5), (-1.5, -0.75)]
        out += [_line(a, b, "F.Fab", 0.1) for a, b in zip(box, box[1:] + box[:1])]
        yard = [(-2, -2), (2, -2), (2, 2), (-2, 2)]
        out += [_line(a, b, "F.CrtYd", 0.05) for a, b in zip(yard, yard[1:] + yard[:1])]
        for sx, sy in ((1, -1), (1, 1), (-1, 1)):
            out += [_line((sx * 1.15, sy * 1.65), (sx * 1.65, sy * 1.65), "F.SilkS", 0.12), _line((sx * 1.65, sy * 1.65), (sx * 1.65, sy * 1.15), "F.SilkS", 0.12)]
        out.append('\t(fp_circle (center -1.95 -1.35) (end -1.83 -1.35) (stroke (width 0.12) (type solid)) (fill yes) (layer "F.SilkS"))\n')
        out.append('\t(model "${KICAD10_3DMODEL_DIR}/Package_DFN_QFN.3dshapes/QFN-16-1EP_3x3mm_P0.5mm_EP1.7x1.7mm.step" (offset (xyz 0 0 0)) (scale (xyz 1 1 1)) (rotate (xyz 0 0 0)))\n')
    return "".join(out) + ")\n"


def u(x: float, y: float) -> tuple[float, float]:
    return (round(x * 2.54, 2), round(y * 2.54, 2))


def _sheet(fp: str) -> Sheet:
    nets = {"1": "3V3", "9": "GND", "17": "GND", "16": "SDA", "15": "SCL", "14": "INT", "2": "GND", "3": "GND", "4": "GND",
            **{str(n): f"P{i}" for i, n in enumerate((5, 6, 7, 8, 10, 11, 12, 13))}}
    return Sheet("Port expander: PCF8574 in a QFN", parts={
        "U1": Part(f"{LIB}:{NAME}", NAME, fp, u(36, 30), nets, text=(2.54, -15.24), stubs={"17": 8.89, "2": 7.62, "3": 7.62, "4": 7.62}),
        "J1": Part("Connector_Generic:Conn_01x05", "I2C", "Connector_PinHeader_2.54mm:PinHeader_1x05_P2.54mm_Vertical", u(17, 28),
                   {"1": "3V3", "2": "GND", "3": "SDA", "4": "SCL", "5": "INT"}, 180, text=(-3.81, -10.16), stubs={"2": 10.16, "1": 5.08}),
        "J2": Part("Connector_Generic:Conn_01x08", "Port", "Connector_PinHeader_2.54mm:PinHeader_1x08_P2.54mm_Vertical", u(54, 30), {str(i + 1): f"P{i}" for i in range(8)}, text=(2.54, 0)),
        "C1": Part("Device:C", "100n", "Capacitor_SMD:C_0603_1608Metric", u(25, 40), {"1": "3V3", "2": "GND"}, text=(2.54, 0)),
        "R1": Part("Device:R", "10k", "Resistor_SMD:R_0603_1608Metric", u(16, 40), {"1": "3V3", "2": "INT"}, text=(2.54, 0)),
    }, flags={"3V3": u(47, 42), "GND": u(52, 40)}, notes=[(u(9, 14), "U1 answers at 0x20 (A0, A1 and A2 to GND). The pull-ups of SDA and SCL are on the board that J1 goes to."),
                                                       (u(9, 16), "Pin 17 is the exposed pad. Table 4-1 does not list it: here it goes to GND, and TI must confirm it.")])


BOX = (100.0, 100.0, 126.0, 124.0)
PLACE = {"J1": (103.5, 117.08, 180), "U1": (113, 112, 0), "C1": (109, 113.9, 270), "R1": (106.8, 103.4, 180), "J2": (122.5, 120.89, 180)}
REFS = {"J1": (103.5, 119.6), "U1": (115.9, 109), "C1": (110.8, 114.6), "R1": (106.8, 101.9), "J2": (119.9, 121.6)}


def tables() -> dict[str, str]:
    return {"sym-lib-table": TABLE.format(kind="sym", ext="kicad_sym"), "fp-lib-table": TABLE.format(kind="fp", ext="pretty")}


def _state(name, scratch, *, step: int) -> State:
    if step < 6:
        files = {f"{LIB}.kicad_sym": symbol_library(step > 0, step > 3), "sym-lib-table": tables()["sym-lib-table"]}
        if step >= 2:
            files |= {"fp-lib-table": tables()["fp-lib-table"], f"{LIB}.pretty/{FP}.kicad_mod": footprint(step >= 3)}
        if step < 5:
            return State(sch=sheets(name, Sheet("Port expander: PCF8574 in a QFN"))[0], files=files)
    libs = {LIB: symbol_library()}
    fp = f"{LIB}:{FP}"
    main, others = sheets(name, _sheet(fp), libs=libs)
    files = {**tables(), f"{LIB}.kicad_sym": symbol_library(), f"{LIB}.pretty/{FP}.kicad_mod": footprint(pad_length=0.7 if step == 7 else 0.6)}
    s = State(sch=main, sheets=others, files=files)
    if step == 5:
        return s
    folder = scratch / f"{name}-lib" / f"{LIB}.pretty"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{FP}.kicad_mod").write_text(footprint())
    d = Design(name, netlist(name, main, others), BOX, PLACE, scratch=scratch, refs=REFS, libs={LIB: folder}, track=0.2)
    # GND and the three address pins go straight into the exposed pad.
    for pin in ("9", "2", "3", "4"):
        x, y = d.at(f"U1.{pin}")
        d.track([f"U1.{pin}", (113, y)], "GND", 0.2)
    # Each line leaves its pad straight and then turns, in the order of the headers: nothing crosses.
    for net, *points in (
        ("P0", "U1.5", (112.25, 115.6), (117.54, 120.89), "J2.1"), ("P1", "U1.6", (112.75, 115), (116.1, 118.35), "J2.2"),
        ("P2", "U1.7", (113.25, 114.4), (114.66, 115.81), "J2.3"), ("P3", "U1.8", (113.75, 114), (114.5, 114.75), (118, 114.75), (119.48, 113.27), "J2.4"),
        ("P4", "U1.10", (116, 112.25), (117.52, 110.73), "J2.5"), ("P5", "U1.11", (115.6, 111.75), (119.16, 108.19), "J2.6"),
        ("P6", "U1.12", (115.2, 111.25), (120.8, 105.65), "J2.7"), ("P7", "U1.13", (113.75, 109), (119.64, 103.11), "J2.8"),
        ("INT", "U1.14", (113.25, 108.4), (111.77, 106.92), "J1.5"), ("INT", "R1.2", (106, 106.92)),
        ("SCL", "U1.15", (112.75, 109.2), (112, 108.45), (107, 108.45), (105.99, 109.46), "J1.4"),
        ("SDA", "U1.16", (112.25, 109.9), (111.6, 109.25), (109, 109.25), (106.25, 112), "J1.3"),
        ("3V3", "U1.1", (110.2, 111.25), (109, 112.45), "C1.1", (108, 113.125), (104.045, 117.08), "J1.1"),
        ("3V3", "R1.1", (108.6, 104.4), (108.6, 105.6), ("V", "B"), (108.6, 111.1), ("V", "F"), (108.95, 111.45), (109, 112.45)),
    ):
        d.track(points, net)
    d.drop("GND")
    d.zone("GND", "F", clearance=0.2)
    d.zone("GND", "B")
    d.stitch("GND", [(109, 121), (119, 102), (106.5, 121), (103, 103), (123, 101.4)])
    d.text("0x20", (109, 118.8), 1.0)
    s.board = d.done()
    return s


STATES = {
    "l0-library": lambda n, s: _state(n, s, step=0),
    "l1-symbol": lambda n, s: _state(n, s, step=1),
    "l2-pads": lambda n, s: _state(n, s, step=2),
    "l3-footprint": lambda n, s: _state(n, s, step=4),
    "l4-assigned": lambda n, s: _state(n, s, step=5),
    "l5-board": lambda n, s: _state(n, s, step=6),
    "l6-library-moved": lambda n, s: _state(n, s, step=7),
}
