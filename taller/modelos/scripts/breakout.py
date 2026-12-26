"""Línea P, P2.3: writes a part's sheet (piezas/<id>.json) from the few measurements of its board.

  python3 -I scripts/breakout.py [id…]      every breakouts/<id>.json without arguments

A breakout is a board, what is soldered on it, a row of header pins and some text. breakouts/<id>.json
says it in millimetres, as one looks at the board from above: x to the right and y down from its
top-left corner, with the header along the top edge (that side faces the breadboard's wires).

  placa      {tam: [w, d], grosor, color, radio}
  agujeros   [[x, y, r]…]
  cabezal    {pines: [name…], x, y, etiquetas: false}   names as in the netlist; x defaults to centred
  patas      [[name, x, y]…]                            loose legs instead of a header
  chips      [{tipo, en: [x, y], …}]                    see CHIPS below; sizes from the data sheets
  textos     [[text, x, y, height, colour?]…]           silkscreen
  pantalla   {nodo, tam: [w, d], en: [x, y], alto, color}   a plane where the bench paints
  sin_usar   {pines: [name…], y, x}                     a row of pads with their names, nothing soldered
  espiras    {en, tam, vueltas, paso}                   a printed loop antenna
  formas     shapes for scripts/pieza.py as they are, in its own frame, for what is not a board
  centro     [x, z]: what stays at the origin when a motor lies beside its board (the whole's middle)

With "protoboard": false the board lies on the table and its header points up, for female wires.

The result is the same kind of sheet as the hand-written ones, so building, validation and delivery
do not change. Nothing here comes from a third-party model.
"""

import json
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BASE = 2.54  # the header's plastic body lifts the board off the breadboard
PITCH = 2.54
SILK = "#efeee6"


def r3(v):
    return round(v, 3)


class Sheet:
    def __init__(self, spec):
        self.s = spec
        w, d = spec["placa"]["tam"] if "placa" in spec else (0, 0)
        self.w, self.d = w, d
        self.t = spec.get("placa", {}).get("grosor", 1.6)
        self.table = not spec.get("protoboard", True)
        self.base = 0.8 if self.table else BASE
        self.top = self.base + self.t
        self.formas, self.pines, self.draw = [], [], []
        self.boxes = {}

    def at(self, x, y):
        """From the board's top-left corner to the sheet's frame (origin at its centre)."""
        return r3(x - self.w / 2), r3(y - self.d / 2)

    def box(self, mat, tam, x, y, h0=0.0, giro=0):
        """tam: [along x, height, along y]; pieces of one material become one mesh."""
        px, pz = self.at(x, y)
        self.boxes.setdefault(mat, []).append({"tipo": "caja", "tam": [r3(v) for v in tam], "en": [px, r3(self.top + h0), pz], "giro": giro})

    def cyl(self, mat, r, h, x, y, h0=0.0, **kw):
        px, pz = self.at(x, y)
        self.boxes.setdefault(mat, []).append({"tipo": kw.pop("tipo", "cilindro"), "r": r, "h": h, "en": [px, r3(self.top + h0), pz], "seg": kw.pop("seg", 20), **kw})

    def text(self, t, x, y, h, col=SILK):
        self.draw.append({"texto": t, "en": [r3(x), r3(y)], "alto": h, "color": col})


# ---- what goes on a board --------------------------------------------------------------------------
def turned(c):
    return c.get("giro", 0) in (90, 270)


def soic(b, c):
    """A package with leads on two sides: tam [body length, body width, height], n leads per side, paso."""
    ln, wd, h = c["tam"]
    n, p, lead = c["n"], c["paso"], c.get("pata", 1.0)
    x, y = c["en"]
    t = turned(c)
    b.box("epoxi", [wd, h - 0.1, ln] if t else [ln, h - 0.1, wd], x, y, 0.1)
    for i in range(n):
        o = (i - (n - 1) / 2) * p
        for side in (-1, 1):
            q = side * (wd / 2 + lead / 2)
            size = [lead, 0.2, p * 0.4] if t else [p * 0.4, 0.2, lead]
            b.box("metal_claro", size, x + (q if t else o), y + (o if t else q), 0.0)
    b.cyl("marca", min(ln, wd) * 0.07, 0.02, x + (-wd * 0.3 if t else -ln * 0.4), y + (-ln * 0.4 if t else wd * 0.3), h, seg=8)
    label(b, c, h)


def qfn(b, c):
    """A package with its pads under it (QFN, LGA, BGA): only its body, and its pads' edge as solder."""
    ln, wd, h = c["tam"]
    x, y = c["en"]
    b.box("metal_claro", [ln + 0.3, 0.06, wd + 0.3], x, y)
    b.box(c.get("material", "epoxi"), [ln, h, wd], x, y, 0.06)
    b.cyl("marca", min(ln, wd) * 0.08, 0.02, x - ln * 0.33, y - wd * 0.33, h + 0.06, seg=8)


def can(b, c):
    """A metal lid with its hole (a gas or pressure sensor)."""
    ln, wd, h = c["tam"]
    x, y = c["en"]
    b.box("metal_claro", [ln, h, wd], x, y)
    if c.get("hueco", True):
        b.cyl("hueco", c.get("hueco_r", min(ln, wd) * 0.1), 0.02, x + ln * 0.2, y + wd * 0.2, h, seg=12)


def passives(b, c):
    """Small resistors and capacitors: en: [[x, y, 0|90, "c"|"r"]…]."""
    ln, wd = (1.6, 0.8) if c.get("caja") != "0402" else (1.0, 0.5)
    for q in c["en"]:
        x, y, a, kind = (list(q) + [0, "c"])[:2] + [q[2] if len(q) > 2 else 0, q[3] if len(q) > 3 else "c"]
        size = lambda l, h, w: [w, h, l] if a == 90 else [l, h, w]
        b.box("metal_claro", size(ln, 0.45, wd), x, y)
        b.box("ceramico" if kind == "c" else "epoxi", size(ln * 0.6, 0.55 if kind == "c" else 0.5, wd * 1.02), x, y)


def terminal(b, c):
    """A screw terminal block: n ways at `paso`, its mouths towards `hacia` (abajo by default)."""
    n, p = c["n"], c.get("paso", 5.08)
    x, y = c["en"]
    t = turned(c)
    ln, wd, h = n * p, c.get("fondo", 7.6), c.get("alto", 10.0)
    b.box(c.get("material", "borne"), [wd, h, ln] if t else [ln, h, wd], x, y)
    for i in range(n):
        o = (i - (n - 1) / 2) * p
        xx, yy = (x, y + o) if t else (x + o, y)
        b.cyl("metal", p * 0.33, 0.1, xx, yy, h, seg=14)
        b.box("hueco", [p * 0.5, 0.06, 0.6], xx, yy, h + 0.1)
        s = c.get("hacia", 1)
        b.box("hueco", [0.1, p * 0.6, p * 0.6] if t else [p * 0.6, p * 0.6, 0.1], xx + (s * wd / 2 if t else 0), yy + (0 if t else s * wd / 2), 1.2)


def jst(b, c):
    n, p = c["n"], c.get("paso", 2.0)
    x, y = c["en"]
    t = turned(c)
    ln, wd, h = n * p + 2.0, c.get("fondo", 5.5), c.get("alto", 5.0)
    b.box("plastico_blanco", [wd, h, ln] if t else [ln, h, wd], x, y)
    b.box("hueco", [wd * 0.7, 0.05, ln - 1.6] if t else [ln - 1.6, 0.05, wd * 0.7], x, y, h)


def usbc(b, c):
    x, y = c["en"]
    t = turned(c)
    b.box("metal", [7.3, 3.2, 8.9] if t else [8.9, 3.2, 7.3], x, y)
    s = c.get("hacia", 1)
    b.box("hueco", [0.1, 2.2, 7.6] if t else [7.6, 2.2, 0.1], x + (s * 3.66 if t else 0), y + (0 if t else s * 3.66), 0.5)


def coil(b, c):
    """A shielded inductor: a grey block with a round winding seen from above."""
    ln, wd, h = c["tam"]
    x, y = c["en"]
    b.box("ferrita", [ln, h, wd], x, y)
    b.cyl("ferrita_clara", min(ln, wd) * 0.4, 0.06, x, y, h, seg=20)


def electrolytic(b, c):
    x, y = c["en"]
    r, h = c["r"], c["h"]
    b.cyl(c.get("material", "metal"), r, h, x, y, 0.4, seg=20)
    b.box("plastico_negro", [2 * r, 0.6, 2 * r], x, y)


def round_(b, c):
    x, y = c["en"]
    b.cyl(c.get("material", "metal"), c["r"], c["h"], x, y, c.get("h0", 0.0), seg=c.get("seg", 24), tipo="capsula" if c.get("domo") else "cilindro")


def block(b, c):
    ln, wd, h = c["tam"]
    x, y = c["en"]
    b.box(c.get("material", "plastico_negro"), [ln, h, wd], x, y, c.get("h0", 0.0))
    label(b, c, h + c.get("h0", 0.0))


def button(b, c):
    x, y = c["en"]
    b.box("metal", [4.0, 1.5, 3.0], x, y)
    b.cyl("plastico_negro", 0.9, 0.6, x, y, 1.5, seg=12)


def led(b, c):
    x, y = c["en"]
    b.box("plastico_blanco", [2.0, 0.8, 1.25], x, y)
    b.box(c.get("material", "luz_roja"), [1.0, 0.05, 1.0], x, y, 0.8)


def sma(b, c):
    """A side-launch coaxial connector on the bottom edge."""
    x, y = c["en"]
    b.box("oro", [6.3, 6.3, 1.6], x, y, -2.4)
    px, pz = b.at(x, y)
    b.boxes.setdefault("oro", []).append({"tipo": "cilindro", "eje": "z", "r": 3.1, "h": 9.0, "en": [px, r3(b.top + 0.75), r3(pz + 0.8)], "seg": 16})
    b.boxes.setdefault("hueco", []).append({"tipo": "cilindro", "eje": "z", "r": 2.2, "h": 0.05, "en": [px, r3(b.top + 0.75), r3(pz + 9.8)], "seg": 16})


def meander(b, c):
    """A printed antenna: drawn on the silkscreen layer's texture, in copper colour."""
    x, y = c["en"]
    w, n, p = c["ancho"], c["vueltas"], c["paso"]
    for i in range(n):
        b.draw.append({"rect": [r3(x), r3(y + i * p), w, r3(p * 0.4)], "color": "#c9a24a"})
        b.draw.append({"rect": [r3(x + (w - p * 0.4 if i % 2 == 0 else 0)), r3(y + i * p), r3(p * 0.4), p], "color": "#c9a24a"})


def label(b, c, h):
    pass


CHIPS = {"so": soic, "qfn": qfn, "lata": can, "pasivos": passives, "bornera": terminal, "jst": jst, "usbc": usbc, "bobina": coil, "electrolitico": electrolytic, "redondo": round_, "bloque": block, "boton": button, "led": led, "sma": sma, "antena": meander}

OWN = {
    "marca": {"base": "#8d9096", "metalico": 0, "rugosidad": 0.8},
    "borne": {"base": "#1f6fb0", "metalico": 0, "rugosidad": 0.5},
    "ferrita": {"base": "#4a4d52", "metalico": 0.1, "rugosidad": 0.7},
    "ferrita_clara": {"base": "#6b6f75", "metalico": 0.1, "rugosidad": 0.7},
    "luz_roja": {"base": "#d8503c", "metalico": 0, "rugosidad": 0.35},
    "luz_verde": {"base": "#4fc46a", "metalico": 0, "rugosidad": 0.35},
    "luz_azul": {"base": "#4a86e0", "metalico": 0, "rugosidad": 0.35},
    "vidrio": {"base": "#0e1116", "metalico": 0.1, "rugosidad": 0.15},
    "cobre": {"base": "#b8763a", "metalico": 0.8, "rugosidad": 0.4},
    "rojo": {"base": "#c23b2e", "metalico": 0, "rugosidad": 0.5},
    "azul": {"base": "#2563a8", "metalico": 0, "rugosidad": 0.5},
    "celeste": {"base": "#5aa5d6", "metalico": 0, "rugosidad": 0.5},
    "verde": {"base": "#2f8a4c", "metalico": 0, "rugosidad": 0.5},
    "gris": {"base": "#85898f", "metalico": 0.1, "rugosidad": 0.6},
    "blanco": {"base": "#eceae2", "metalico": 0, "rugosidad": 0.5},
    "acero": {"base": "#b7bcc2", "metalico": 0.8, "rugosidad": 0.35},
    "goma": {"base": "#2a2b2e", "metalico": 0, "rugosidad": 0.9},
    "cable_rojo": {"base": "#c43a30", "metalico": 0, "rugosidad": 0.6},
    "cable_negro": {"base": "#1d1e20", "metalico": 0, "rugosidad": 0.6},
}


def shift(shapes, dx, dz):
    for f in shapes:
        if f["tipo"] == "grupo":
            shift(f["partes"], dx, dz)
        for q in [f["en"]] if "en" in f else f.get("puntos", []):
            q[0], q[2] = r3(q[0] - dx), r3(q[2] - dz)


def build(spec):
    b = Sheet(spec)
    board = "placa" in spec
    holes = [list(h) for h in spec.get("agujeros", [])]
    if board:
        head = spec.get("cabezal")
        legs = [list(p) for p in spec.get("patas", [])]
        if head:
            n = len(head["pines"])
            x0 = head.get("x", b.w / 2 - (n - 1) * PITCH / 2)
            y0 = head.get("y", 1.7)
            legs += [[name, x0 + i * PITCH, y0] for i, name in enumerate(head["pines"])]
            hx, hz = b.at(x0 + (n - 1) * PITCH / 2, y0)
            b.formas.append({"tipo": "caja", "nombre": "cabezal", "material": "plastico_negro", "tam": [r3(n * PITCH), 2.5, 2.5], "en": [hx, r3(b.top) if b.table else 0.02, hz], "bisel": 0.2})
            if head.get("etiquetas", True):
                for name, x, y in legs:
                    b.text(name, x, y + 2.4, {1: 0.95, 2: 0.95, 3: 0.75, 4: 0.6, 5: 0.5}.get(len(name), 0.42))
        for name, x, y in legs:
            px, pz = b.at(x, y)
            b.draw.append({"circulo": [r3(x), r3(y), 0.95], "color": "#e9c46a"})
            ends = (0.2, r3(b.top + 8.6)) if b.table else (r3(b.top + 1.4), -6.0)
            b.pines.append({"nombre": name, "x": px, "z": pz, "y": ends[1], "patita": {"r": 0.32, "seccion": "cuadrada", "puntos": [[px, ends[0], pz], [px, ends[1], pz]]}})
        for x, y, r in holes:
            b.draw.append({"circulo": [x, y, r3(r + 0.6)], "color": "#d9dcde"})
    else:
        for name, x, z, *pts in spec.get("patas", []):
            pin = {"nombre": name, "x": x, "z": z, "y": -6.0}
            if pts:
                pin["y"] = pts[0][-1][1]
                pin["patita"] = {"r": 0.3, "puntos": pts[0], "material": pts[1] if len(pts) > 1 else "metal_claro"}
            b.pines.append(pin)
    for c in spec.get("chips", []):
        CHIPS[c["tipo"]](b, c)
    pads = spec.get("sin_usar")
    if pads:
        n = len(pads["pines"])
        x0 = pads.get("x", b.w / 2 - (n - 1) * PITCH / 2)
        for i, name in enumerate(pads["pines"]):
            b.draw.append({"circulo": [r3(x0 + i * PITCH), pads["y"], 0.95], "color": "#e9c46a"})
            b.draw.append({"circulo": [r3(x0 + i * PITCH), pads["y"], 0.5], "color": "#0b0b0c"})
            b.text(name, x0 + i * PITCH, pads["y"] + (2.0 if pads["y"] < b.d / 2 else -1.9), 0.75)
    loop = spec.get("espiras")
    if loop:
        for i in range(loop["vueltas"]):
            w, d = loop["tam"][0] - 2 * i * loop["paso"], loop["tam"][1] - 2 * i * loop["paso"]
            x, y = loop["en"][0] - w / 2, loop["en"][1] - d / 2
            for line in ([x, y, x + w, y], [x, y + d, x + w, y + d], [x, y, x, y + d], [x + w, y, x + w, y + d]):
                b.draw.append({"linea": [r3(v) for v in line], "ancho": 0.6, "color": "#3f74bd"})
    for t in spec.get("textos", []):
        b.text(*t)
    if board:
        # the short side of the texture keeps the board's proportion; 512 px is the contract's most
        k = min(512 / b.w, 512 / b.d, 24)
        b.formas.insert(0, {
            "tipo": "placa", "nombre": "pcb", "material": "pcb", "tam": [b.w, b.t, b.d], "en": [0, b.base, 0],
            "radio": spec["placa"].get("radio", 1.0),
            "agujeros": [[*b.at(x, y), r] for x, y, r in holes],
        })
    for mat, parts in b.boxes.items():
        b.formas.append({"tipo": "grupo", "nombre": f"en_{mat}", "material": mat, "partes": parts})
    scr = spec.get("pantalla")
    if scr:
        x, z = b.at(*scr["en"])
        b.formas.append({"tipo": "plano", "nombre": f"screen:{scr['nodo']}", "material": "vidrio", "tam": scr["tam"], "en": [x, r3(b.top + scr["alto"]), z]})
    b.formas += spec.get("formas", [])
    used = {f["material"] for f in b.formas} | {p.get("patita", {}).get("material") for p in b.pines}
    mats = {k: v for k, v in OWN.items() if k in used}
    mats.update(spec.get("materiales", {}))
    out = {
        "id": spec["id"], "nombre": spec["nombre"], "version": spec.get("version", 1), "modulo": spec["modulo"],
        "netlist": spec.get("netlist", ["VCC", "GND"]), "fisicos": spec.get("fisicos", []),
        "protoboard": spec.get("protoboard", True), "fuentes": spec["fuentes"], "estado": spec.get("estado", "medidas habituales"),
        "por_verificar": spec.get("por_verificar", ["Placa ilustrativa: el tamaño y la posición de lo soldado cambian según quién la fabrica; mide la tuya."] if board else []),
        "nota_netlist": spec.get("nota_netlist", "Las señales son las de module.json; VCC y GND los agrega netlist.ts."),
        "cuerpo": spec.get("cuerpo", ["pcb"]), "base_y_cuerpo": spec.get("base_y", b.base if board else 0.0),
        "presupuesto": {"kb": 150, **spec.get("presupuesto", {})},
        "extras": spec.get("extras", {}), "generado": "scripts/breakout.py",
    }
    if "centro" in spec:
        shift(b.formas, *spec["centro"])
        for pin in b.pines:
            pin["x"], pin["z"] = r3(pin["x"] - spec["centro"][0]), r3(pin["z"] - spec["centro"][1])
            for q in pin.get("patita", {}).get("puntos", []):
                q[0], q[2] = r3(q[0] - spec["centro"][0]), r3(q[2] - spec["centro"][1])
    if board:
        mats["pcb"] = {"textura": "cara", "metalico": 0, "rugosidad": 0.55}
        out["texturas"] = {"cara": {"tam": [int(b.w * k), int(b.d * k)], "mm": [b.w, b.d], "fondo": spec["placa"]["color"], "dibujos": b.draw}}
    if "paso" in spec:
        out["paso"] = spec["paso"]
    return {**out, "materiales": mats, "formas": b.formas, "pines": b.pines}


def main():
    src = REPO / "breakouts"
    ids = sys.argv[1:] or sorted(p.stem for p in src.glob("*.json"))
    for i in ids:
        spec = json.loads((src / f"{i}.json").read_text())
        if spec["id"] != i:
            raise SystemExit(f"{i}: its id says {spec['id']}")
        (REPO / "piezas" / f"{i}.json").write_text(json.dumps(build(spec), ensure_ascii=False, indent=1) + "\n")
    print(f"fichas: {len(ids)}")


main()
