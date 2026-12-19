"""FirmLab Etapa 25.3: the Raspberry Pi Zero 2 W, an own model (MIT) built in Blender from Raspberry Pi
Ltd's official documents. No other model is used as a source.

  blender -b --factory-startup -P scripts/zero2w.py -- <placas/raspberry-pi-zero-2w.medidas.json> <out.glb> [--header]

Every measure comes from placas/raspberry-pi-zero-2w.medidas.json, which says where each one was
read (the mechanical drawing RP-008358-DS-1, the test pad sheet, the official photos only to tell
which outline is which part and its colour). Drawing frame: mm from the PCB's top-left corner, x
right, y down, the 40-pin header along the top edge. Blender frame: x = x − 32.5, y = 15 − y, z up
with the PCB's top face at z = 0; the glTF exporter turns it into FirmLab's board frame (mm, origin
at the PCB's centre, its top face at y = 0, z down the top view).

Nodes FirmLab reads (packages/pack-schema/src/models.test.ts, the explorer):
  holecentre:1…4, pin1:J8, pad:J8:1…40 (with --header also pin:J8:1…40), part:<id> for each
  component, anchor:<callout> with extras.lights (the part:* nodes it lights).
Materials are named after the style guide's pieces (estilo/materiales.json): the workshop's
placa.sh then applies the library, bakes the contact shadows and validates.
"""

from __future__ import annotations

import json
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :]
M = json.load(open(ARGS[0]))
OUT = ARGS[1]
HEADER = "--header" in ARGS
W, H, T = M["pcb"]["ancho"], M["pcb"]["alto"], M["pcb"]["espesor"]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLL = scene.collection


def P(x: float, y: float, z: float = 0.0) -> Vector:
    """Drawing (mm from the top-left corner, y down) → Blender (centre, y up, z up)."""
    return Vector((x - W / 2, H / 2 - y, z))


# ---- materials: one per style-guide piece, coloured as the guide says (placa.sh redoes them) -------
LIB = json.load(open("/w/estilo/materiales.json"))["piezas"]
MATS: dict[str, bpy.types.Material] = {}


def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def mat(piece: str, colour: str | None = None) -> bpy.types.Material:
    key = f"{piece}:{colour or ''}"
    if key in MATS:
        return MATS[key]
    base = colour or LIB[piece]["base"]
    if base in ("placa", "conservar", "textura"):
        base = M["pcb"]["color"]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    m.use_backface_culling = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    h = base.lstrip("#")
    b.inputs["Base Color"].default_value = (*(srgb_to_lin(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)), 1.0)
    b.inputs["Metallic"].default_value = LIB[piece]["metalico"]
    b.inputs["Roughness"].default_value = LIB[piece]["rugosidad"]
    MATS[key] = m
    return m


# ---- mesh helpers ------------------------------------------------------------------------------
def obj(name: str, bm: bmesh.types.BMesh, material: bpy.types.Material, parent=None, at: Vector | None = None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    COLL.objects.link(o)
    place(o, at, parent)
    return o


def place(o, at: Vector | None, parent) -> None:
    """At `at` in the board's frame. Parents are only moved, never turned or scaled: a child's
    location is relative to its parent's (Blender's world matrices are not updated yet here)."""
    at = Vector((0, 0, 0)) if at is None else at
    if parent is not None:
        o.parent = parent
        o.location = at - parent.location
    else:
        o.location = at


def empty(name: str, at: Vector, parent=None, lights: list[str] | None = None):
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.5
    COLL.objects.link(e)
    place(e, at, parent)
    if lights is not None:
        e["lights"] = lights
    return e


def box_bm(sx: float, sy: float, sz: float, bevel: float = 0.0) -> bmesh.types.BMesh:
    """A box sx × sy × sz whose base sits at z = 0, centred in x and y."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, sz / 2), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect="EDGES", profile=0.5)
    return bm


def rounded_rect(bm, cx: float, cy: float, sx: float, sy: float, r: float, z0: float, z1: float, seg: int = 6):
    """A rounded rectangle prism from z0 to z1, added to bm (its faces are returned)."""
    pts = []
    corners = [(sx / 2 - r, sy / 2 - r, 0), (-sx / 2 + r, sy / 2 - r, 90), (-sx / 2 + r, -sy / 2 + r, 180), (sx / 2 - r, -sy / 2 + r, 270)]
    for x, y, a0 in corners:
        for i in range(seg + 1):
            a = math.radians(a0 + 90 * i / seg)
            pts.append((cx + x + r * math.cos(a), cy + y + r * math.sin(a)))
    bottom = [bm.verts.new((x, y, z0)) for x, y in pts]
    face = bm.faces.new(bottom)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    top = [v for v in ext["geom"] if isinstance(v, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, z1 - z0), verts=top)
    bmesh.ops.reverse_faces(bm, faces=[face])
    return bm


def cylinder_bm(r: float, h: float, seg: int = 16, z0: float = 0.0) -> bmesh.types.BMesh:
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, z0 + h / 2), verts=bm.verts)
    return bm


def ring_bm(r_out: float, r_in: float, h: float, seg: int = 16, square: bool = False) -> bmesh.types.BMesh:
    """An annular pad (a square one for pin 1): outer shape minus a round hole, h thick, base at 0."""
    bm = bmesh.new()
    outer, inner = [], []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        if square:
            k = 1 / max(abs(math.cos(a)), abs(math.sin(a)))
            outer.append((r_out * k * math.cos(a), r_out * k * math.sin(a)))
        else:
            outer.append((r_out * math.cos(a), r_out * math.sin(a)))
        inner.append((r_in * math.cos(a), r_in * math.sin(a)))
    for z in (0.0, h):
        o = [bm.verts.new((x, y, z)) for x, y in outer]
        n = [bm.verts.new((x, y, z)) for x, y in inner]
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((o[i], o[j], n[j], n[i]))
            if z == 0.0:
                f.normal_flip()
    bm.verts.ensure_lookup_table()
    vs = list(bm.verts)
    o0, n0, o1, n1 = vs[0:seg], vs[seg : 2 * seg], vs[2 * seg : 3 * seg], vs[3 * seg : 4 * seg]
    for i in range(seg):
        j = (i + 1) % seg
        bm.faces.new((o0[i], o0[j], o1[j], o1[i]))
        bm.faces.new((n0[j], n0[i], n1[i], n1[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def join_bm(*parts: bmesh.types.BMesh) -> bmesh.types.BMesh:
    me = bpy.data.meshes.new("tmp")
    out = bmesh.new()
    for p in parts:
        p.to_mesh(me)
        p.free()
        out.from_mesh(me)
    bpy.data.meshes.remove(me)
    return out


def boolean_cut(target, cutters: list) -> None:
    for c in cutters:
        mod = target.modifiers.new("cut", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = c
        mod.solver = "EXACT"
        bpy.context.view_layer.objects.active = target
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(c)


def text_bm(text: str, size: float, rot: float = 0.0) -> bmesh.types.BMesh:
    """Silkscreen letters: Blender's own font, flat (0.02 mm), size = cap height in mm."""
    cu = bpy.data.curves.new("t", "FONT")
    cu.body = text
    cu.size = size * 1.4
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.01
    cu.resolution_u = 2
    o = bpy.data.objects.new("t", cu)
    COLL.objects.link(o)
    me = o.to_mesh().copy()
    o.to_mesh_clear()
    bpy.data.objects.remove(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.translate(bm, vec=(0, 0, 0.01), verts=bm.verts)
    if rot:
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(rot), 3, "Z"), verts=bm.verts)
    return bm


# ---- the PCB: FR4 between two thin solder-mask layers, all with the mounting and header holes ------
r = M["pcb"]["radio_esquina"]
holes = M["agujeros"]
hdr = M["header"]
MASK = 0.03


def j8(n: int) -> tuple[float, float]:
    """Pin n of J8 (odd pins on pin 1's row, even ones on the edge row)."""
    (x1, y_odd), (_, y_even) = hdr["pin1"], hdr["fila_par"]
    return x1 + ((n - 1) // 2) * hdr["paso"], (y_odd if n % 2 else y_even)


def plate(name: str, z0: float, z1: float, material, parent=None):
    """A rounded-rectangle layer of the board from z0 to z1, its holes cut (Blender's exact boolean)."""
    bm = bmesh.new()
    rounded_rect(bm, 0, 0, W, H, r, z0, z1, seg=8)
    o = obj(name, bm, material)
    cut = [obj(f"cut{i}", cylinder_bm(holes["diametro"] / 2, T + 1, 24, -T - 0.5), mat("hueco"), at=P(x, y))
           for i, (x, y) in enumerate(holes["centros"])]
    cut += [obj(f"cutj{n}", cylinder_bm(hdr["agujero"] / 2, T + 1, 12, -T - 0.5), mat("hueco"), at=P(*j8(n))) for n in range(1, 41)]
    boolean_cut(o, cut)
    if parent is not None:
        place(o, None, parent)
    return o


# Three sibling layers, not parent and children: the workshop bakes the contact shadows only on the
# top mask ("^part:pcb$" matches a node or any of its ancestors).
pcb = plate("part:pcb", -MASK, 0.0, mat("mascara"))
plate("pcb:nucleo", -T + MASK, -MASK, mat("sustrato"))
plate("pcb:mascara-abajo", -T, -T + MASK, mat("mascara"))

# Mounting holes: a ring of bare board around each (no mask: the pale ring of the photos), plated.
for i, (x, y) in enumerate(holes["centros"], 1):
    obj(f"hole:{i}", ring_bm(holes["anillo"] / 2, holes["diametro"] / 2 + 0.01, 0.03, 32), mat("sustrato"), at=P(x, y, 0.0))
    obj(f"hole:{i}:cobre", ring_bm(holes["diametro"] / 2 + 0.45, holes["diametro"] / 2 + 0.01, 0.04, 32), mat("pad_enig"), at=P(x, y, 0.0))
    empty(f"holecentre:{i}", P(x, y))

# J8: 40 plated pads on both faces (pin 1 square), or the header when --header.
for n in range(1, 41):
    x, y = j8(n)
    bm = join_bm(ring_bm(hdr["pad"] / 2, hdr["agujero"] / 2, 0.035, 16, square=(n == 1)))
    pad = obj(f"pad:J8:{n}", bm, mat("pad_enig"), at=P(x, y, 0.0))
    under = ring_bm(hdr["pad"] / 2, hdr["agujero"] / 2, 0.035, 16, square=(n == 1))
    bmesh.ops.translate(under, vec=(0, 0, -T - 0.035), verts=under.verts)
    obj(f"pad:J8:{n}:abajo", under, mat("pad_enig"), parent=pad, at=P(x, y, 0.0))
x1, y1 = j8(1)
empty("pin1:J8", P(x1, y1))
if HEADER:
    xs = [j8(n)[0] for n in (1, 39)]
    cx, cy = (xs[0] + xs[1]) / 2, (j8(1)[1] + j8(2)[1]) / 2
    body = obj("part:header-J8", box_bm(20 * 2.54, 2 * 2.54, 2.5, 0.15), mat("plastico_negro"), at=P(cx, cy, 0.0))
    for n in range(1, 41):
        x, y = j8(n)
        pin = box_bm(0.64, 0.64, 11.3, 0.05)
        bmesh.ops.translate(pin, vec=(0, 0, -3.0), verts=pin.verts)
        obj(f"pin:J8:{n}", pin, mat("oro"), at=P(x, y, 0.0))

# ---- components, from the drawing's outlines ---------------------------------------------------
parts: dict[str, bpy.types.Object] = {}
tops: dict[str, Vector] = {}


def part(pid: str, spec: dict) -> bpy.types.Object:
    x0, y0, x1, y1 = spec["caja"]
    hgt = spec["alto"]
    cx, cy, sx, sy = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0
    kind = spec["forma"]
    root = empty(f"part:{pid}", P(cx, cy, 0.0))
    at = P(cx, cy, 0.0)

    def sub(name: str, bm, piece: str, colour: str | None = None, dz: float = 0.0, dx: float = 0.0, dy: float = 0.0):
        return obj(f"{pid}:{name}", bm, mat(piece, colour), parent=root, at=at + Vector((dx, dy, dz)))

    if kind == "sip":  # the RP3A0: a BGA's thin laminate and the black moulded body with its marking
        sub("sustrato", box_bm(sx, sy, 0.25), "pcb_modulo", "#2f3a2c")
        sub("cuerpo", box_bm(sx - 0.3, sy - 0.3, hgt - 0.25, 0.12), "epoxi", dz=0.25)
        sub("marca", text_bm(spec.get("marca", ""), 1.1), "serigrafia", "#8d8f93", dz=hgt, dy=-1.0)
    elif kind == "blindaje":  # a shield can with a slightly inset lid
        bm = bmesh.new()
        rounded_rect(bm, 0, 0, sx, sy, 0.6, 0.0, hgt - 0.1, 4)
        sub("lata", bm, "metal")
        bm = bmesh.new()
        rounded_rect(bm, 0, 0, sx - 0.5, sy - 0.5, 0.4, hgt - 0.1, hgt, 4)
        sub("tapa", bm, "metal")
    elif kind == "microsd":  # metal shell, card slot facing the left edge
        sub("carcasa", box_bm(sx, sy, hgt, 0.08), "metal")
        sub("ranura", box_bm(0.6, sy - 1.6, hgt - 0.5), "hueco", dz=0.25, dx=-sx / 2 + 0.25)
        for k in range(8):
            sub(f"contacto{k}", box_bm(0.5, 0.7, 0.05), "oro", dz=hgt, dx=-sx / 2 + 2.0 + k * 1.1, dy=sy / 2 - 1.2)
    elif kind == "mini_hdmi":  # shell with the type-C plug opening on the board's edge
        sub("carcasa", box_bm(sx, sy, hgt, 0.15), "metal")
        sub("boca", box_bm(sx - 1.4, 0.6, hgt - 0.9), "hueco", dz=0.45, dy=-sy / 2 + 0.25)
        sub("lengua", box_bm(sx - 4.0, 0.7, 0.5), "plastico_negro", dz=hgt / 2 - 0.25, dy=-sy / 2 + 0.3)
    elif kind == "micro_usb":  # micro-B shell, opening on the edge, two lugs
        sub("carcasa", box_bm(sx, sy, hgt, 0.12), "metal")
        sub("boca", box_bm(sx - 1.2, 0.6, hgt - 0.9), "hueco", dz=0.45, dy=-sy / 2 + 0.25)
        sub("lengua", box_bm(sx - 3.2, 0.7, 0.35), "plastico_negro", dz=hgt / 2, dy=-sy / 2 + 0.3)
        for side in (-1, 1):
            sub(f"oreja{side}", box_bm(0.6, 1.6, 0.25), "metal", dx=side * (sx / 2 + 0.3), dy=0.8)
    elif kind == "fpc":  # the CSI connector: beige body and contacts, black latch on the board's edge
        sub("cuerpo", box_bm(sx - 1.2, sy, hgt - 0.3), "plastico_beige", dx=-0.6)
        sub("traba", box_bm(1.2, sy, hgt, 0.1), "plastico_negro", dx=sx / 2 - 0.6)
        for k in range(22):
            sub(f"contacto{k}", box_bm(0.6, 0.25, 0.05), "oro", dz=hgt - 0.3, dx=-sx / 2 + 0.2, dy=-sy / 2 + 1.75 + k * 0.5)
    elif kind == "chip":
        sub("cuerpo", box_bm(sx, sy, hgt, 0.08), "epoxi")
    elif kind == "inductor":
        if spec.get("octogono"):
            bm = cylinder_bm(min(sx, sy) / 2, hgt, 8)
            bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(22.5), 3, "Z"), verts=bm.verts)
            sub("cuerpo", bm, "epoxi", "#2b2c2e")
        else:
            sub("cuerpo", box_bm(sx, sy, hgt, 0.12), "epoxi", "#2b2c2e")
    elif kind == "cristal":
        sub("base", box_bm(sx, sy, 0.3), "ceramico", "#d9d2bf")
        sub("tapa", box_bm(sx - 0.4, sy - 0.4, hgt - 0.3, 0.08), "metal", dz=0.3)
    elif kind == "led":
        sub("cuerpo", box_bm(sx, sy, hgt * 0.6), "plastico_blanco")
        sub("lente", box_bm(sx - 0.2, sy - 0.2, hgt * 0.4), "led_verde", dz=hgt * 0.6)
    else:
        raise SystemExit(f"{pid}: unknown shape {kind}")
    parts[pid] = root
    tops[pid] = P(cx, cy, hgt)
    return root


for pid, spec in M["piezas"].items():
    part(pid, spec)


# Passives with generic shapes (0402 and 0603): only where they do not touch a component.
def free(x0: float, y0: float, x1: float, y1: float) -> bool:
    for spec in M["piezas"].values():
        a0, b0, a1, b1 = spec["caja"]
        if x0 < a1 + 0.2 and x1 > a0 - 0.2 and y0 < b1 + 0.2 and y1 > b0 - 0.2:
            return False
    for x, y in holes["centros"]:
        if x0 < x + holes["anillo"] / 2 and x1 > x - holes["anillo"] / 2 and y0 < y + holes["anillo"] / 2 and y1 > y - holes["anillo"] / 2:
            return False
    return y0 > 6.3 and y1 < 29.5 and x0 > 0.5 and x1 < 64.5


pas = empty("part:pasivos", P(W / 2, H / 2, 0.0))
placed = 0
for kind, x, y, vertical in M["pasivos"]:
    sx, sy, hz = (1.0, 0.5, 0.35) if kind.endswith("0402") else (1.6, 0.8, 0.45)
    if vertical:
        sx, sy = sy, sx
    if not free(x - sx / 2, y - sy / 2, x + sx / 2, y + sy / 2):
        continue
    body = "ceramico" if kind.startswith("C") else "epoxi"
    colour = "#c9a77a" if kind == "C0805" else None
    if kind == "C0805":
        sx, sy, hz = (2.0, 1.25, 0.9) if not vertical else (1.25, 2.0, 0.9)
    bm = box_bm(sx - (0 if vertical else 0.5), sy - (0.5 if vertical else 0), hz)
    o = obj(f"pasivo{placed}:cuerpo", bm, mat(body, colour), parent=pas, at=P(x, y, 0.0))
    for s in (-1, 1):
        t = box_bm(0.25 if not vertical else sx, sy if not vertical else 0.25, hz)
        off = Vector(((sx / 2 - 0.125) * s, 0, 0)) if not vertical else Vector((0, (sy / 2 - 0.125) * s, 0))
        obj(f"pasivo{placed}:terminal{s}", t, mat("metal_claro"), parent=pas, at=P(x, y, 0.0) + off)
    placed += 1
print(f"ZERO2W pasivos {placed} de {len(M['pasivos'])}")

# Test pads on the bottom face, from the official sheet (bottom view, origin at the top view's
# bottom-right corner: x = 65 − X, y = 30 − Y).
tp = empty("part:test-pads", P(W / 2, H / 2, -T))
for label, X, Y in M["test_pads"]["pads"]:
    x, y = W - X, H - Y
    bm = cylinder_bm(M["test_pads"]["diametro"] / 2, 0.035, 16, -0.035)
    obj(f"tp:{label}:{x:.2f}", bm, mat("pad_enig"), parent=tp, at=P(x, y, -T))

# Silkscreen: the header's frame and the labels seen on the official photos.
silk = empty("part:serigrafia", P(W / 2, H / 2, 0.0))
fx0, fy0, fx1, fy1 = M["serigrafia"]["marco_header"]
bm = bmesh.new()
for a, b in (((fx0, fy0), (fx1, fy0)), ((fx1, fy0), (fx1, fy1)), ((fx1, fy1), (fx0, fy1)), ((fx0, fy1), (fx0, fy0))):
    (ax, ay), (bx, by) = a, b
    lx, ly = abs(bx - ax) + 0.15, abs(by - ay) + 0.15
    piece = box_bm(lx, ly, 0.02)
    bmesh.ops.translate(piece, vec=(P((ax + bx) / 2, (ay + by) / 2).x, P((ax + bx) / 2, (ay + by) / 2).y, 0.0), verts=piece.verts)
    me = bpy.data.meshes.new("tmp")
    piece.to_mesh(me)
    piece.free()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
obj("silk:marco", bm, mat("serigrafia"), parent=silk)
for k, (txt, x, y, size, rot) in enumerate(M["serigrafia"]["textos"]):
    obj(f"silk:texto{k}", text_bm(txt, size, rot), mat("serigrafia"), parent=silk, at=P(x, y, 0.0))

# ---- callouts: each anchor at the top centre of its part, lighting it ---------------------------
for cid, spec in M["llamadas"].items():
    if spec["pieza"] == "header-J8":
        xs = [j8(n)[0] for n in range(1, 41)]
        ys = [j8(n)[1] for n in range(1, 41)]
        at = P((min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, 8.5 if HEADER else 0.2)
        lights = ["part:header-J8"] if HEADER else [f"pad:J8:{n}" for n in range(1, 41)]
    else:
        at = tops[spec["pieza"]]
        lights = [f"part:{spec['pieza']}"]
    at = Vector((round(at.x, 2), round(at.y, 2), round(at.z, 2)))
    empty(f"anchor:{cid}", at, lights=lights)

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_extras=True,
    export_yup=True,
    export_apply=True,
    export_materials="EXPORT",
    use_selection=False,
)
print(f"ZERO2W {OUT}")
