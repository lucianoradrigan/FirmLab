"""FirmLab Línea P (P4.2): the ESP32-S3-WROOM-1 module, an own model (MIT) built in Blender from the
module's data sheet. No other model is used as a source.

  blender -b --factory-startup -P scripts/wroom.py -- <placas/esp32-s3-wroom-1.medidas.json> <out.glb>

Every measure comes from the .medidas.json, which says where it was read. Frame of the drawing: the
module's centre, x to the right and y down with the antenna up (the footprint's own). Here the module
lies with the antenna to the right: x_b = -y, y_b = -x, z up, the PCB's top face at z = 0; the glTF
exporter turns it into FirmLab's board frame (mm, y up, z down the top view).

Nodes FirmLab reads: part:<id> for each component, pad:1…41, pin1:PAD, anchor:<callout> with
extras.lights. The numbers over the shield are FirmLab's, to find a pad: the real module has none.
"""

from __future__ import annotations

import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :]
M = json.load(open(ARGS[0]))
OUT = ARGS[1]
L, W, T = M["pcb"]["largo"], M["pcb"]["ancho"], M["pcb"]["espesor"]
LIB = json.load(open("/w/estilo/materiales.json"))["piezas"]

bpy.ops.wm.read_factory_settings(use_empty=True)
COLL = bpy.context.scene.collection
MATS: dict[str, bpy.types.Material] = {}
# Blender's own copy of Inter (SIL Open Font License 1.1); only its outlines end in the model.
FONT = bpy.data.fonts.load(os.path.join(bpy.utils.resource_path("LOCAL"), "datafiles", "fonts", "Inter.woff2"))


def at(x: float, y: float, z: float = 0.0) -> Vector:
    return Vector((-y, -x, z))


def mat(piece: str, colour: str | None = None) -> bpy.types.Material:
    key = f"{piece}:{colour or ''}"
    if key not in MATS:
        base = (colour or LIB[piece]["base"]).lstrip("#")
        lin = [int(base[i : i + 2], 16) / 255 for i in (0, 2, 4)]
        lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in lin]
        m = bpy.data.materials.new(key)
        m.use_nodes = True
        m.use_backface_culling = True
        b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        b.inputs["Base Color"].default_value = (*lin, 1.0)
        b.inputs["Metallic"].default_value = LIB[piece]["metalico"]
        b.inputs["Roughness"].default_value = LIB[piece]["rugosidad"]
        MATS[key] = m
    return MATS[key]


def obj(name: str, bm: bmesh.types.BMesh, material, where: Vector, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(material)
    o = bpy.data.objects.new(name, me)
    COLL.objects.link(o)
    o.location = where - (parent.location if parent else Vector((0, 0, 0)))
    if parent:
        o.parent = parent
    return o


def empty(name: str, where: Vector, lights: list[str] | None = None):
    e = bpy.data.objects.new(name, None)
    COLL.objects.link(e)
    e.location = where
    if lights is not None:
        e["lights"] = lights
    return e


def box(sx: float, sy: float, sz: float, bevel: float = 0.0, x: float = 0.0, y: float = 0.0, z: float = 0.0) -> bmesh.types.BMesh:
    """A box whose base sits at z, centred in x and y."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(x, y, z + sz / 2), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, affect="EDGES", profile=0.5)
    return bm


def join(parts: list[bmesh.types.BMesh]) -> bmesh.types.BMesh:
    me = bpy.data.meshes.new("tmp")
    out = bmesh.new()
    for p in parts:
        p.to_mesh(me)
        p.free()
        out.from_mesh(me)
    bpy.data.meshes.remove(me)
    return out


def text(body: str, size: float, x: float, y: float, rot: float = 0.0) -> bmesh.types.BMesh:
    """Flat letters (0.02 mm); size: the height of a capital, mm."""
    cu = bpy.data.curves.new("t", "FONT")
    cu.font = FONT
    cu.body, cu.size, cu.extrude, cu.resolution_u = body, size * 1.4, 0.01, 1
    cu.align_x = cu.align_y = "CENTER"
    o = bpy.data.objects.new("t", cu)
    COLL.objects.link(o)
    me = o.to_mesh().copy()
    o.to_mesh_clear()
    bpy.data.objects.remove(o)
    bm = bmesh.new()
    bm.from_mesh(me)
    bpy.data.meshes.remove(me)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(rot), 3, "Z"), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(x, y, 0.01), verts=bm.verts)
    return bm


# ---- the PCB: its mask above and below, the bare FR4 between ---------------------------------------
MASK = 0.03
pcb = obj("part:pcb", box(L, W, MASK, z=-MASK), mat("mascara", M["pcb"]["color"]), at(0, 0))
obj("pcb:nucleo", box(L, W, T - 2 * MASK, z=-T + MASK), mat("sustrato"), at(0, 0))
obj("pcb:mascara-abajo", box(L, W, MASK, z=-T), mat("mascara", M["pcb"]["color"]), at(0, 0))

# ---- the pads: on the edge, above and below, as half holes ----------------------------------------
P = M["pads"]
where: dict[int, tuple[float, float, str]] = {}
for i in range(P["por_lado"]):
    where[1 + i] = (-W / 2, P["primero_y"] + i * P["paso"], "x")
    where[40 - i] = (W / 2, P["primero_y"] + i * P["paso"], "x")
for i in range(P["abajo"]):
    where[15 + i] = (P["abajo_x"] + i * P["paso"], L / 2, "y")
for n, (x, y, axis) in sorted(where.items()):
    deep, wide = P["hondo"], P["ancho"]
    inward = (-1 if x > 0 else 1) * deep / 2 if axis == "x" else 0.0
    up = -deep / 2 if axis == "y" else 0.0
    c = at(x + inward, y + up)
    size = (wide, deep) if axis == "x" else (deep, wide)
    edge = at(x, y) - c
    skin = (wide, 0.06) if axis == "x" else (0.06, wide)
    pad = join([
        box(*size, 0.035),
        box(*size, 0.035, z=-T - 0.035),
        box(*skin, T + 0.07, x=edge.x, y=edge.y, z=-T - 0.035),
    ])
    obj(f"pad:{n}", pad, mat("pad_enig"), c)
    # The half hole of the edge, a dark drop on the plating.
    hole = bmesh.new()
    bmesh.ops.create_cone(hole, cap_ends=True, segments=16, radius1=0.275, radius2=0.275, depth=T + 0.09)
    bmesh.ops.translate(hole, vec=(edge.x, edge.y, -T / 2), verts=hole.verts)
    out = Vector((edge.x, edge.y, 0)).normalized()
    bmesh.ops.bisect_plane(hole, geom=[*hole.verts, *hole.edges, *hole.faces], plane_co=Vector((edge.x, edge.y, 0)) + out * 0.034, plane_no=out, clear_outer=True)
    bmesh.ops.holes_fill(hole, edges=hole.edges)
    bmesh.ops.recalc_face_normals(hole, faces=hole.faces)
    obj(f"pad:{n}:agujero", hole, mat("hueco"), c, bpy.data.objects[f"pad:{n}"])
e = P["epad"]
obj("pad:41", box(e["lado"], e["lado"], 0.035, z=-T - 0.035), mat("pad_enig"), at(e["x"], e["y"]))
empty("pin1:PAD", at(where[1][0], where[1][1]))

# ---- the shield, with its text --------------------------------------------------------------------
S = M["blindaje"]
high = M["alto_total"] - T
shield = obj("part:blindaje", box(S["largo"], S["ancho"], high, 0.18), mat("metal"), at(S["x"], S["y"]))
marks = [text(t, s, dx, dy) for t, s, dx, dy in S["textos"]]
obj("marca", join(marks), mat("epoxi"), at(S["x"], S["y"], high), shield)
numbers = []
for n, (x, y, axis) in sorted(where.items()):
    q = at(S["x"], S["y"])
    c = at(x, y)
    lx = min(max(c.x - q.x, -S["largo"] / 2 + 0.75), S["largo"] / 2 - 0.55)
    ly = min(max(c.y - q.y, -S["ancho"] / 2 + 0.8), S["ancho"] / 2 - 0.8)
    if axis == "y":
        # The row along the short edge, turned: it runs up the shield.
        numbers.append(text(str(n), 0.62, -S["largo"] / 2 + 0.95, (c.y - q.y) * 0.8))
    else:
        numbers.append(text(str(n), 0.62, lx, ly))
obj("numeros", join(numbers), mat("epoxi", "#b3261e"), at(S["x"], S["y"], high), shield)

# ---- the antenna: the track's zigzag at the free end ------------------------------------------------
A = M["antena"]
tracks = []
n, x0, x1, y0, y1, w = A["vueltas"], A["x0"], A["x1"], A["y0"], A["y1"], A["pista"]
step = (y1 - y0) / n
for i in range(n + 1):
    yy = y0 + i * step
    p, q = at(x0, yy), at(x1, yy)
    tracks.append(box(w, abs(q.y - p.y), 0.03, x=p.x, y=(p.y + q.y) / 2))
    if i < n:
        xx = x1 if i % 2 == 0 else x0
        p, q = at(xx, yy), at(xx, yy + step)
        tracks.append(box(abs(q.x - p.x) + w, w, 0.03, x=(p.x + q.x) / 2, y=p.y))
obj("part:antena", join(tracks), mat("pad_enig", "#c9b27a"), Vector((0, 0, 0)))

# ---- callouts --------------------------------------------------------------------------------------
LIGHTS = {"blindaje": ["part:blindaje"], "antena": ["part:antena"], "pads": [f"pad:{i}" for i in range(1, 41)], "epad": ["pad:41"]}
for cid, spec in M["llamadas"].items():
    x, y, z = spec["en"]
    v = at(x, y, z)
    empty(f"anchor:{cid}", Vector((round(v.x, 2), round(v.y, 2), round(v.z, 2))), LIGHTS[spec["pieza"]])

bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_extras=True, export_yup=True, export_apply=True, export_materials="EXPORT", use_selection=False)
print(f"WROOM {OUT}")
