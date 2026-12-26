"""FirmLab Etapa 28A: builds one part (a breadboard, an LED, a servo…) from its sheet, piezas/<id>.json.

  blender -b --factory-startup -P scripts/pieza.py -- <piezas/<id>.json> <out.glb> [variant] [--imagen out.png]

Generic, as redisenar.py is: nothing here knows about a particular part. The sheet lists the part's
shapes (boxes, cylinders, capsules, tubes, planes, discs, repeated shapes and the breadboard grid),
its materials (the style guide's pieces from estilo/materials.json, or its own), its pins with their
legs, and the named nodes of the contract with the 28B (§2 of the stage document):

  pin:<name>     an empty at the tip of each leg or pin, named as in the netlist (module.json)
  emit:<name>    the mesh that glows, with its own material and emissive 0
  anim:<name>    an empty the simulation or the student moves; its axis and range go in extras
  screen:<name>  a plane with UVs 0–1 where the 28B paints a screen

Frame of the sheet: millimetres, glTF axes (x right, y up, z towards the viewer), origin at the
centre of the part's base, on the plane it rests on (the breadboard's top face is y = 0 for the
parts that plug into it). The script turns it into Blender's (metres, z up) and the glTF exporter
turns it back: the GLB comes out in metres, y up, front towards +z.

Values like "${color_hex}" are taken from the sheet's parameters (a variant overrides them); a
"valor" in ohms adds the parameter "bandas" (the colour code: digit, digit, multiplier, tolerance).

Next to the GLB it writes <out>.extras.json (the extras of each named node: the root's breadboard
grid, the anim:* ranges…), which scripts/extras_pieza.py puts into the GLB: Blender's exporter does
not keep nested lists of objects reliably.
"""

from __future__ import annotations

import copy
import json
import math
import re
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index("--") + 1 :]
SHEET_PATH, OUT = ARGS[0], ARGS[1]
VARIANT = ARGS[2] if len(ARGS) > 2 and not ARGS[2].startswith("--") else None
IMAGE = ARGS[ARGS.index("--imagen") + 1] if "--imagen" in ARGS else None
S = 0.001  # mm → m

SHEET = json.load(open(SHEET_PATH))
LIB = json.load(open(Path(__file__).resolve().parent.parent / "estilo" / "materiales.json"))["piezas"]
WORK = Path(OUT).parent
WORK.mkdir(parents=True, exist_ok=True)

# ---- parameters and variants ---------------------------------------------------------------------
EIA = ["#1b1b1b", "#7a4a1e", "#d4231c", "#f07b14", "#f2d31b", "#2e9a3c", "#2456c8", "#7d3fb4", "#8a8a8a", "#f4f4f4"]
GOLD, SILVER = "#c9a227", "#b9bcc0"


def colour_code(ohms: float) -> list[str]:
    """The four bands of a resistor (EIA colour code, 5 % gold tolerance)."""
    exp = 0
    while ohms >= 100:
        ohms /= 10
        exp += 1
    while ohms < 10 and exp > -2:
        ohms *= 10
        exp -= 1
    digits = int(round(ohms))
    if digits >= 100:
        digits //= 10
        exp += 1
    mult = EIA[exp] if exp >= 0 else (GOLD if exp == -1 else SILVER)
    return [EIA[digits // 10], EIA[digits % 10], mult, GOLD]


def parameters() -> dict:
    p = dict(SHEET.get("parametros", {}))
    if VARIANT:
        p.update(SHEET["variantes"][VARIANT])
    if "valor" in p:
        p["bandas"] = colour_code(float(p["valor"]))
    return p


PARAMS = parameters()


def evaluate(expr: str):
    """Plain arithmetic over the parameters (the sheets are the workshop's own files)."""
    names = {k: v for k, v in PARAMS.items() if isinstance(v, (int, float, bool))}
    return eval(expr, {"__builtins__": {}}, names)  # noqa: S307


def wanted(p: dict) -> bool:
    """A shape or pin with "si" only exists when it is true, with "si_no" only when it is false."""
    return bool(p.get("si", True)) and not p.get("si_no", False)


def subst(v):
    if isinstance(v, str):
        whole = re.fullmatch(r"\$\{([^}]+)\}", v)
        if whole:
            return lookup(whole.group(1))
        return re.sub(r"\$\{([^}]+)\}", lambda m: str(lookup(m.group(1))), v)
    if isinstance(v, list):
        return [subst(x) for x in v]
    if isinstance(v, dict):
        return {k: subst(x) for k, x in v.items() if k != "variantes"}
    return v


def lookup(path: str):
    if re.search(r"[-+*/() ]", path) or re.search(r"[-+*/]", path):
        return evaluate(path)
    cur = PARAMS
    for k in path.split("."):
        cur = cur[int(k)] if isinstance(cur, list) else cur[k]
    return cur


SPEC = subst(copy.deepcopy(SHEET))
PART_ID = SPEC["id"] if not VARIANT else SPEC.get("id_variante", SPEC["id"])

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLL = scene.collection
EXTRAS: dict[str, dict] = {}


def V(x: float, y: float, z: float) -> Vector:
    """Sheet frame (mm, glTF axes) → Blender (m, z up). glTF (x, y, z) = Blender (x, z, −y)."""
    return Vector((x * S, -z * S, y * S))


# ---- materials -------------------------------------------------------------------------------------
MATS: dict[str, bpy.types.Material] = {}


def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(srgb_to_lin(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4))  # type: ignore[return-value]


def material(key: str) -> bpy.types.Material:
    if key in MATS:
        return MATS[key]
    own = SPEC.get("materiales", {}).get(key)
    d = own if own is not None else LIB[key]
    m = bpy.data.materials.new(key)
    m.use_nodes = True
    m.use_backface_culling = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    base = d.get("base", "#8a8f95")
    if d.get("textura"):
        img = TEXTURES[d["textura"]]
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = img
        tex.interpolation = "Linear"
        nt.links.new(tex.outputs["Color"], b.inputs["Base Color"])
    else:
        b.inputs["Base Color"].default_value = (*rgb(base), 1.0)
    b.inputs["Metallic"].default_value = d.get("metalico", 0)
    b.inputs["Roughness"].default_value = d.get("rugosidad", 0.5)
    alpha = d.get("alfa", 1.0)
    if alpha < 1.0:
        b.inputs["Alpha"].default_value = alpha
        m.surface_render_method = "BLENDED"
    if d.get("emision"):
        b.inputs["Emission Color"].default_value = (*rgb(d.get("emision_color", base)), 1.0)
        b.inputs["Emission Strength"].default_value = d["emision"]
    MATS[key] = m
    return m


# ---- textures: shapes with numpy-free pixel lists, then text with blf ------------------------------
TEXTURES: dict[str, bpy.types.Image] = {}


def make_texture(name: str, spec: dict) -> None:
    """spec: {tam: [w, h] px, mm: [width, height] of the area it covers, fondo, dibujos: [...]}.
    Drawings in mm from the area's top-left corner, as one reads the printed part:
      {rect: [x, y, w, h], color, radio?}  {circulo: [cx, cy, r], color}  {linea: [x0, y0, x1, y1], ancho, color}
      {texto, en: [cx, cy], alto (mm), color}"""
    import blf
    import imbuf

    w, h = spec["tam"]
    mw, mh = spec["mm"]
    kx, ky = w / mw, h / mh
    px = [0.0] * (w * h * 4)
    bg = (*rgb(spec.get("fondo", "#ffffff")), 1.0)
    # Pixels are written as sRGB-encoded values: the image is saved as PNG (sRGB).
    def enc(c: float) -> float:
        return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055

    def fill(x0: int, y0: int, x1: int, y1: int, col, inside=None) -> None:
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
        for yy in range(y0, y1):
            row = (h - 1 - yy) * w  # mm y down → image rows from the bottom
            for xx in range(x0, x1):
                if inside is None or inside(xx + 0.5, yy + 0.5):
                    i = (row + xx) * 4
                    px[i : i + 4] = col

    bgc = [enc(c) for c in bg[:3]] + [1.0]
    for i in range(w * h):
        px[i * 4 : i * 4 + 4] = bgc
    texts = []
    for d in spec.get("dibujos", []):
        col = [enc(c) for c in rgb(d.get("color", "#000000"))] + [1.0]
        if "rect" in d:
            x, y, ww, hh = d["rect"]
            r = d.get("radio", 0) * kx
            X0, Y0, X1, Y1 = x * kx, y * ky, (x + ww) * kx, (y + hh) * ky

            def inside(a, b, X0=X0, Y0=Y0, X1=X1, Y1=Y1, r=r):
                if r <= 0:
                    return True
                cx = min(max(a, X0 + r), X1 - r)
                cy = min(max(b, Y0 + r), Y1 - r)
                return (a - cx) ** 2 + (b - cy) ** 2 <= r * r

            fill(int(X0), int(Y0), int(math.ceil(X1)), int(math.ceil(Y1)), col, inside if r > 0 else None)
        elif "circulo" in d:
            cx, cy, r = d["circulo"]
            CX, CY, R = cx * kx, cy * ky, r * kx
            fill(int(CX - R), int(CY - R), int(CX + R) + 1, int(CY + R) + 1, col, lambda a, b: (a - CX) ** 2 + (b - CY) ** 2 <= R * R)
        elif "linea" in d:
            x0, y0, x1, y1 = d["linea"]
            half = d.get("ancho", 0.3) / 2
            X0, Y0, X1, Y1 = (min(x0, x1) - half) * kx, (min(y0, y1) - half) * ky, (max(x0, x1) + half) * kx, (max(y0, y1) + half) * ky
            fill(int(X0), int(Y0), int(math.ceil(X1)), int(math.ceil(Y1)), col)
        elif "texto" in d:
            texts.append(d)
    raw = WORK / f"{PART_ID}-{name}.base.png"
    img = bpy.data.images.new(f"{name}-base", w, h, alpha=False)
    img.pixels.foreach_set(px)
    img.filepath_raw = str(raw)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    out = WORK / f"{PART_ID}-{name}.png"
    if texts:
        ib = imbuf.load(str(raw))
        with blf.bind_imbuf(0, ib):
            for d in texts:
                size = max(6, int(round(d["alto"] * ky * 1.38)))  # cap height → em size
                blf.size(0, size)
                r_, g_, b_ = (int(d.get("color", "#000000").lstrip("#")[i : i + 2], 16) / 255 for i in (0, 2, 4))
                blf.color(0, r_, g_, b_, 1.0)
                tw, _ = blf.dimensions(0, d["texto"])
                cap = d["alto"] * ky
                cx, cy = d["en"][0] * kx, d["en"][1] * ky
                blf.position(0, cx - tw / 2, (h - cy) - cap / 2, 0)
                blf.draw_buffer(0, d["texto"])
        imbuf.write(ib, filepath=str(out))
    else:
        raw.rename(out)
    tex = bpy.data.images.load(str(out))
    tex.name = name
    tex.pack()
    TEXTURES[name] = tex


# ---- geometry: vertex lists in the sheet frame (mm), then one Blender object each -----------------
OBJECTS: dict[str, bpy.types.Object] = {}
ROOT = bpy.data.objects.new(PART_ID, None)
COLL.objects.link(ROOT)
OBJECTS[PART_ID] = ROOT
TRIS = 0


def world_of(name: str) -> Vector:
    """An object's position in the sheet frame (mm): parents are only moved, never turned."""
    o = OBJECTS[name]
    p = Vector((0, 0, 0))
    while o is not None and o is not ROOT:
        p += o.location
        o = o.parent
    return Vector((p.x / S, p.z / S, -p.y / S))


def add_object(name: str, verts, faces, mat_key: str | None, parent: str | None, uvs=None, smooth=None, bevel: float = 0.0):
    """verts in the sheet frame (mm), absolute; faces as index tuples; uvs per face corner."""
    global TRIS
    parent = parent or PART_ID
    origin = world_of(parent) if parent != PART_ID else Vector((0, 0, 0))
    bm = bmesh.new()
    bv = [bm.verts.new(V(x - origin.x, y - origin.y, z - origin.z)) for x, y, z in verts]
    uv_layer = bm.loops.layers.uv.new("UVMap") if uvs is not None else None
    for fi, f in enumerate(faces):
        face = bm.faces.new([bv[i] for i in f])
        if smooth is not None:
            face.smooth = bool(smooth[fi])
        if uv_layer is not None:
            for loop, uv in zip(face.loops, uvs[fi]):
                loop[uv_layer].uv = uv
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel * S, segments=1, affect="EDGES", profile=0.5)
    TRIS += sum(len(f.verts) - 2 for f in bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if mat_key:
        me.materials.append(material(mat_key))
    o = bpy.data.objects.new(name, me)
    COLL.objects.link(o)
    o.parent = OBJECTS[parent]
    OBJECTS[name] = o
    return o


def add_empty(name: str, at, parent: str | None = None, extras: dict | None = None):
    parent = parent or PART_ID
    origin = world_of(parent) if parent != PART_ID else Vector((0, 0, 0))
    e = bpy.data.objects.new(name, None)
    e.empty_display_size = 0.002
    COLL.objects.link(e)
    e.parent = OBJECTS[parent]
    e.location = V(at[0] - origin.x, at[1] - origin.y, at[2] - origin.z)
    OBJECTS[name] = e
    if extras:
        EXTRAS[name] = extras
    return e


def axis_frame(axis: str):
    """Map (u, v, w) with w along `axis` to the sheet frame."""
    if axis == "y":
        return lambda u, v, w: (v, w, u)
    if axis == "x":
        return lambda u, v, w: (w, u, v)
    return lambda u, v, w: (u, v, w)  # z


def g_box(p: dict):
    sx, sy, sz = p["tam"]
    cx, cy, cz = p.get("en", [0, 0, 0])
    x0, x1, z0, z1, y0, y1 = cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2, cy, cy + sy
    verts = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
    # outward normals (right-hand order in the sheet's frame)
    top = (7, 6, 5, 4)
    faces = [(0, 1, 2, 3), top, (4, 5, 1, 0), (5, 6, 2, 1), (6, 7, 3, 2), (7, 4, 0, 3)]
    if p.get("sin_tapa"):
        faces = [f for f in faces if f != top]
    uvs = None
    if p.get("uv_arriba"):
        # Only the top face carries the texture (front edge at v = 0); the rest map to a corner.
        uvs = [[(0, 0)] * 4 for _ in faces]
        if top in faces:
            uvs[faces.index(top)] = [(0, 0), (1, 0), (1, 1), (0, 1)]
    return verts, faces, uvs, None


def g_cylinder(p: dict, dome: bool = False):
    r, h = p["r"], p["h"]
    seg = p.get("seg", 16)
    cx, cy, cz = p.get("en", [0, 0, 0])
    f = axis_frame(p.get("eje", "y"))
    r_top = p.get("r_arriba", r)
    verts, faces, smooth, uvs = [], [], [], []
    ring = lambda rr, w: [f(rr * math.cos(2 * math.pi * i / seg), rr * math.sin(2 * math.pi * i / seg), w) for i in range(seg)]
    side0, side1 = ring(r, 0), ring(r_top, h)
    verts += side0 + side1
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((i, j, seg + j, seg + i))
        smooth.append(not p.get("facetado"))
    # caps with their own vertices (a hard edge at the rim)
    b0 = len(verts)
    verts += ring(r, 0)
    faces.append(tuple(b0 + i for i in range(seg))[::-1])
    smooth.append(False)
    if dome:
        rings = max(2, seg // 4)
        prev = list(range(seg, 2 * seg))
        for k in range(1, rings + 1):
            a = math.pi / 2 * k / rings
            if k < rings:
                start = len(verts)
                verts += ring(r_top * math.cos(a), h + r_top * math.sin(a))
                cur = list(range(start, start + seg))
                for i in range(seg):
                    j = (i + 1) % seg
                    faces.append((prev[i], prev[j], cur[j], cur[i]))
                    smooth.append(True)
                prev = cur
            else:
                verts.append(f(0, 0, h + r_top))
                top = len(verts) - 1
                for i in range(seg):
                    faces.append((prev[i], prev[(i + 1) % seg], top))
                    smooth.append(True)
    else:
        t0 = len(verts)
        verts += ring(r_top, h)
        faces.append(tuple(t0 + i for i in range(seg)))
        smooth.append(False)
    top_face = len(faces) - 1 if not dome else None
    if p.get("uv_tapa") and top_face is not None:
        # the top cap reads from above: u along x, v towards the back (−z)
        uvs = [[(0.5, 0.5)] * len(fc) for fc in faces]
        uvs[top_face] = [(0.5 + verts[i][0] / (2 * r_top), 0.5 - verts[i][2] / (2 * r_top)) for i in faces[top_face]]
    else:
        uvs = None
    verts = [(x + cx, y + cy, z + cz) for x, y, z in verts]
    return verts, faces, uvs, smooth


def g_tube(p: dict):
    """A swept polyline: round (seg sides) or square (seccion: cuadrada), with flat end caps."""
    pts = [Vector(q) for q in p["puntos"]]
    r = p["r"]
    square = p.get("seccion") == "cuadrada"
    seg = 4 if square else p.get("seg", 6)
    verts, faces, smooth = [], [], []
    # parallel-transport frame
    t0 = (pts[1] - pts[0]).normalized()
    ref = Vector((0, 0, 1)) if abs(t0.z) < 0.9 else Vector((1, 0, 0))
    n = t0.cross(ref).normalized()
    rings = []
    for i, p0 in enumerate(pts):
        if i == 0:
            t = t0
        elif i == len(pts) - 1:
            t = (pts[i] - pts[i - 1]).normalized()
        else:
            t = ((pts[i] - pts[i - 1]).normalized() + (pts[i + 1] - pts[i]).normalized()).normalized()
        n = (n - t * n.dot(t)).normalized()
        b = t.cross(n)
        # widen the ring at a joint so the tube keeps its radius through the bend
        k = 1.0
        if 0 < i < len(pts) - 1:
            d = (pts[i] - pts[i - 1]).normalized().dot(t)
            k = 1 / max(d, 0.5)
        ring = []
        for s in range(seg):
            a = 2 * math.pi * s / seg + (math.pi / 4 if square else 0)
            rr = r * (math.sqrt(2) if square else 1)
            off = n * (rr * math.cos(a)) + b * (rr * math.sin(a))
            # only the component in the bend plane is widened (approximation)
            ring.append(p0 + off * k if k != 1.0 else p0 + off)
        rings.append(len(verts))
        verts += [tuple(v) for v in ring]
    for i in range(len(pts) - 1):
        a0, a1 = rings[i], rings[i + 1]
        for s in range(seg):
            q = (s + 1) % seg
            faces.append((a0 + s, a0 + q, a1 + q, a1 + s))
            smooth.append(not square)
    faces.append(tuple(rings[0] + s for s in range(seg))[::-1])
    smooth.append(False)
    faces.append(tuple(rings[-1] + s for s in range(seg)))
    smooth.append(False)
    return verts, faces, None, smooth


def g_plane(p: dict):
    w, d = p["tam"]
    cx, cy, cz = p.get("en", [0, 0, 0])
    if p.get("normal", "y") == "y":
        verts = [(cx - w / 2, cy, cz + d / 2), (cx + w / 2, cy, cz + d / 2), (cx + w / 2, cy, cz - d / 2), (cx - w / 2, cy, cz - d / 2)]
    else:  # facing +z: d is its height
        verts = [(cx - w / 2, cy, cz), (cx + w / 2, cy, cz), (cx + w / 2, cy + d, cz), (cx - w / 2, cy + d, cz)]
    return verts, [(0, 1, 2, 3)], [[(0, 0), (1, 0), (1, 1), (0, 1)]], None


def g_board(p: dict):
    """A circuit board seen from above: `tam` [w, thickness, d], round corners (`radio`) and real round
    holes (`agujeros`: [x, z, r] from its centre). Its top face carries the texture's UVs."""
    from mathutils.geometry import tessellate_polygon

    w, t, d = p["tam"]
    cx, y0, cz = p.get("en", [0, 0, 0])
    r = p.get("radio", 0)
    outer = []
    for sx, sz, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ox, oz = sx * (w / 2 - r), sz * (d / 2 - r)
        steps = 4 if r else 0
        for i in range(steps + 1):
            a = math.radians(a0 + (90 * i / steps if steps else 0))
            outer.append((ox + r * math.cos(a), oz + r * math.sin(a)))
    loops = [outer]
    for hx, hz, hr in p.get("agujeros", []):
        loops.append([(hx + hr * math.cos(-2 * math.pi * i / 12), hz + hr * math.sin(-2 * math.pi * i / 12)) for i in range(12)])
    flat = [q for loop in loops for q in loop]
    tris = tessellate_polygon([[Vector((x, z, 0)) for x, z in loop] for loop in loops])
    verts, faces, uvs = [], [], []
    uv = lambda x, z: (0.5 + x / w, 0.5 - z / d)
    for y, up in ((y0 + t, True), (y0, False)):
        b = len(verts)
        verts += [(cx + x, y, cz + z) for x, z in flat]
        for tri in tris:
            (ax, az), (bx, bz), (ex, ez) = (flat[i] for i in tri)
            # in the sheet's frame a face looks up when (b − a) × (c − a) has y > 0
            looks_up = (bz - az) * (ex - ax) - (bx - ax) * (ez - az) > 0
            f = tuple(tri) if looks_up == up else tuple(tri)[::-1]
            faces.append(tuple(b + i for i in f))
            uvs.append([uv(*flat[i]) if up else (0.002, 0.002) for i in f])
    for loop in loops:
        # own vertices for the walls: a hard edge at the rim
        b, n = len(verts), len(loop)
        verts += [(cx + x, y0, cz + z) for x, z in loop] + [(cx + x, y0 + t, cz + z) for x, z in loop]
        for i in range(n):
            j = (i + 1) % n
            faces.append((b + i, b + n + i, b + n + j, b + j))
            uvs.append([(0.002, 0.002)] * 4)
    return verts, faces, uvs, None


def oriented(fn):
    """Primitives may be turned about y by `giro` degrees (around their `en`)."""

    def wrap(p):
        verts, faces, uvs, smooth = fn(p)
        a = math.radians(p.get("giro", 0))
        if a:
            cx, _, cz = p.get("en", [0, 0, 0])
            c, s = math.cos(a), math.sin(a)
            verts = [(cx + (x - cx) * c + (z - cz) * s, y, cz - (x - cx) * s + (z - cz) * c) for x, y, z in verts]
        return verts, faces, uvs, smooth

    return wrap


GEN = {
    "caja": oriented(g_box),
    "cilindro": oriented(g_cylinder),
    "capsula": oriented(lambda p: g_cylinder(p, dome=True)),
    "tubo": g_tube,
    "plano": g_plane,
    "placa": g_board,
}


def g_group(p: dict):
    return merge([build_shape(q) for q in p["partes"] if wanted(q)])



def merge(parts):
    verts, faces, uvs, smooth = [], [], [], []
    any_uv = any(u is not None for _, _, u, _ in parts)
    for v, f, u, s in parts:
        base = len(verts)
        verts += v
        faces += [tuple(i + base for i in fc) for fc in f]
        smooth += s if s is not None else [False] * len(f)
        if any_uv:
            uvs += u if u is not None else [[(0, 0)] * len(fc) for fc in f]
    return verts, faces, (uvs if any_uv else None), smooth


def build_shape(p: dict):
    kind = p["tipo"]
    if kind == "grupo":
        return g_group(p)
    if kind == "repetir":
        parts = []
        inner = p["pieza"]
        nx, ny, nz = (p["n"] + [1, 1, 1])[:3]
        dx, dy, dz = (p["cada"] + [0, 0, 0])[:3]
        base = inner.get("en") or [0, 0, 0]
        for i in range(nx):
            for j in range(ny):
                for k in range(nz):
                    q = dict(inner)
                    if "puntos" in q:
                        q["puntos"] = [[a + i * dx, b + j * dy, c + k * dz] for a, b, c in q["puntos"]]
                    else:
                        q["en"] = [base[0] + i * dx, base[1] + j * dy, base[2] + k * dz]
                    parts.append(build_shape(q))
        return merge(parts)
    return GEN[kind](p)


def shape(p: dict) -> None:
    if p["tipo"] == "protoboard":
        breadboard(p)
        return
    verts, faces, uvs, smooth = build_shape(p)
    add_object(p["nombre"], verts, faces, p["material"], p.get("padre"), uvs, smooth, p.get("bisel", 0))


# ---- the breadboard: a grid of quads around real holes, the silkscreen in one texture --------------
def breadboard(p: dict) -> None:
    P = p["paso"]
    L, W, T = p["largo"], p["ancho"], p["alto"]
    ncol = p["columnas"]
    rows = p["filas"]  # a–j
    hole = p["agujero"]
    depth = p["profundidad"]
    col_x = {c: (c - (ncol + 1) / 2) * P for c in range(1, ncol + 1)}
    # rows: a–e, the channel, f–j
    za = -(len(rows) / 2 + (p["canaleta_pasos"] - 1) / 2) * P
    row_z = {}
    for i, r in enumerate(rows):
        row_z[r] = za + (i + (p["canaleta_pasos"] - 1 if i >= len(rows) // 2 else 0)) * P
    zc = (row_z[rows[len(rows) // 2 - 1]] + row_z[rows[len(rows) // 2]]) / 2
    cw = p["canaleta_ancho"]
    # rails: a group of 5 holes, a gap, and so on
    rails = []
    for rail in p["rieles"]:
        z = row_z[rows[0]] - rail["pasos_desde_a"] * P if rail["lado"] == "arriba" else row_z[rows[-1]] + rail["pasos_desde_a"] * P
        cols = []
        c = rail["primera_columna"]
        for _g in range(rail["grupos"]):
            cols += list(range(c, c + 5))
            c += 6
        rails.append({**rail, "z": z, "cols": cols})
    holes: dict[tuple[float, float], str] = {}
    for r in rows:
        for c in range(1, ncol + 1):
            holes[(round(col_x[c], 3), round(row_z[r], 3))] = f"{r}{c}"
    for rail in rails:
        for k, c in enumerate(rail["cols"]):
            holes[(round(col_x[c], 3), round(rail["z"], 3))] = f"{rail['id']}{k + 1}"

    h = hole / 2
    # the silkscreen texture: holes, the rail lines, the letters and numbers
    tw = p["textura_px"]
    th = int(round(tw * W / L / 4)) * 4
    to_mm = lambda x, z: (x + L / 2, z + W / 2)  # mm from the top-left corner (back-left)
    draw = []
    for (x, z), _name in holes.items():
        a, b = to_mm(x, z)
        draw.append({"rect": [a - h, b - h, hole, hole], "color": p["color_agujero_textura"]})
    draw.append({"rect": [0, zc - cw / 2 + W / 2, L, cw], "color": p["color_canaleta"]})
    for rail in rails:
        a0 = col_x[rail["cols"][0]] - P * 1.2 + L / 2
        a1 = col_x[rail["cols"][-1]] + P * 1.2 + L / 2
        outward = -1 if rail["lado"] == "arriba" else 1
        # the line runs beside the rail, on the side away from its partner
        partner = next(r for r in rails if r["lado"] == rail["lado"] and r is not rail)
        off = 1 if rail["z"] > partner["z"] else -1
        zl = rail["z"] + off * P * 0.62 + W / 2
        draw.append({"linea": [a0, zl, a1, zl], "ancho": 0.45, "color": rail["color"]})
        for xe in (a0 - 1.9, a1 + 1.9):
            draw.append({"texto": rail["signo"], "en": [xe, rail["z"] + W / 2], "alto": 1.9, "color": rail["color"]})
        _ = outward
    ink = p["color_tinta"]
    for r in rows:
        for c in (1, ncol):
            side = -1 if c == 1 else 1
            draw.append({"texto": r, "en": [col_x[c] + side * P * 1.15 + L / 2, row_z[r] + W / 2], "alto": 1.3, "color": ink})
    for c in range(1, ncol + 1):
        if c == 1 or c % 5 == 0:
            for r, side in ((rows[0], -1), (rows[-1], 1)):
                draw.append({"texto": str(c), "en": [col_x[c] + L / 2, row_z[r] + side * P * 1.1 + W / 2], "alto": 1.25, "color": ink})
    make_texture(p["textura"], {"tam": [tw, th], "mm": [L, W], "fondo": p["color_fondo"], "dibujos": draw})

    xs = sorted({-L / 2, L / 2} | {round(x + s, 4) for x in col_x.values() for s in (-h, h)})
    zs_set = {-W / 2, W / 2, round(zc - cw / 2, 4), round(zc + cw / 2, 4)}
    for z in list(row_z.values()) + [r["z"] for r in rails]:
        zs_set |= {round(z - h, 4), round(z + h, 4)}
    zs = sorted(zs_set)
    in_channel = lambda z: zc - cw / 2 - 1e-6 <= z <= zc + cw / 2 + 1e-6
    Tc = T - p["canaleta_hondo"]
    # top grid (shared vertices), the channel floor with its own
    verts, faces, uvs = [], [], []
    index: dict[tuple[int, int, int], int] = {}

    def vid(i: int, j: int, low: bool) -> int:
        key = (i, j, low)
        if key not in index:
            index[key] = len(verts)
            verts.append((xs[i], Tc if low else T, zs[j]))
        return index[key]

    uv_of = lambda x, z: ((x + L / 2) / L, (W / 2 - z) / W)
    hole_cells = []
    for i in range(len(xs) - 1):
        for j in range(len(zs) - 1):
            cx, cz = (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2
            if (round(cx, 3), round(cz, 3)) in holes:
                hole_cells.append((i, j))
                continue
            low = in_channel(cz)
            q = (vid(i, j + 1, low), vid(i + 1, j + 1, low), vid(i + 1, j, low), vid(i, j, low))
            faces.append(q)
            uvs.append([uv_of(*(verts[k][0], verts[k][2])) for k in q])
    add_object(p["nombre"] + ":cara", verts, faces, p["material_cara"], None, uvs, [True] * len(faces))
    # holes: four walls and a floor each, in the dark material (no UVs)
    hv, hf = [], []
    for i, j in hole_cells:
        x0, x1, z0, z1 = xs[i], xs[i + 1], zs[j], zs[j + 1]
        b = len(hv)
        hv += [(x0, T, z0), (x1, T, z0), (x1, T, z1), (x0, T, z1), (x0, T - depth, z0), (x1, T - depth, z0), (x1, T - depth, z1), (x0, T - depth, z1)]
        hf += [(b + 0, b + 1, b + 5, b + 4), (b + 1, b + 2, b + 6, b + 5), (b + 2, b + 3, b + 7, b + 6), (b + 3, b + 0, b + 4, b + 7), (b + 4, b + 5, b + 6, b + 7)]
    # walls face into the hole and the floor faces up
    hf = [f[::-1] for f in hf]
    add_object(p["nombre"] + ":agujeros", hv, hf, p["material_agujero"], None, None, [True] * len(hf))
    # channel walls and the body below the top face
    cv, cf = [], []
    for z, sgn in ((zc - cw / 2, 1), (zc + cw / 2, -1)):
        b = len(cv)
        cv += [(-L / 2, T, z), (L / 2, T, z), (L / 2, Tc, z), (-L / 2, Tc, z)]
        cf.append((b + 3, b + 2, b + 1, b) if sgn > 0 else (b, b + 1, b + 2, b + 3))
    add_object(p["nombre"] + ":canaleta", cv, cf, p["material_cuerpo"], None)
    bv, bf, _, _ = g_box({"tam": [L, T, W], "en": [0, 0, 0], "sin_tapa": True})
    add_object(p["nombre"] + ":cuerpo", bv, bf, p["material_cuerpo"], None)

    # the grid in the root's extras, in metres (board frame: origin at the centre of its base)
    m = lambda v: round(v * S, 6)
    groups = []
    for c in range(1, ncol + 1):
        half = len(rows) // 2
        groups.append({"id": f"col{c}-{rows[0]}{rows[half - 1]}", "agujeros": [f"{r}{c}" for r in rows[:half]]})
        groups.append({"id": f"col{c}-{rows[half]}{rows[-1]}", "agujeros": [f"{r}{c}" for r in rows[half:]]})
    for rail in rails:
        ids = [f"{rail['id']}{k + 1}" for k in range(len(rail["cols"]))]
        if rail.get("cortado"):
            mid = len(ids) // 2
            groups += [{"id": f"riel{rail['id']}-1", "agujeros": ids[:mid]}, {"id": f"riel{rail['id']}-2", "agujeros": ids[mid:]}]
        else:
            groups.append({"id": f"riel{rail['id']}", "agujeros": ids})
    EXTRAS[PART_ID] = {
        "tipo": "protoboard",
        "puntos": len(holes),
        "unidades": "m",
        "alto": m(T),
        "paso": m(P),
        "columnas": ncol,
        "filas": rows,
        "a1": [m(col_x[1]), m(T), m(row_z[rows[0]])],
        "columna_x": {"1": m(col_x[1]), "paso": m(P)},
        "fila_z": {r: m(z) for r, z in row_z.items()},
        "canaleta": {"z": m(zc), "ancho": m(cw)},
        "rieles": [
            {"id": r["id"], "signo": r["signo"], "lado": r["lado"], "z": m(r["z"]), "columnas": r["cols"], "cortado": bool(r.get("cortado")), "color": r["color"]}
            for r in rails
        ],
        "agujeros": {name: [m(x), m(z)] for (x, z), name in sorted(holes.items(), key=lambda kv: kv[1])},
        "conexiones": groups,
        "nota": "Agujeros en metros (x, z) sobre la cara superior (y = alto). Cada grupo de 'conexiones' es un nodo eléctrico: filas a–e y f–j por columna; cada riel a lo largo (o en dos mitades si 'cortado').",
    }


# ---- pins and their legs --------------------------------------------------------------------------
def pins() -> None:
    for pin in SPEC.get("pines", []):
        if not wanted(pin):
            continue
        tip = [pin["x"], pin.get("y", -6.0), pin["z"]]
        leg = pin.get("patita")
        if leg:
            pts = leg.get("puntos") or [[pin["x"], leg["desde"], pin["z"]], tip]
            verts, faces, _, smooth = g_tube({"puntos": pts, "r": leg["r"], "seccion": leg.get("seccion"), "seg": leg.get("seg", 6)})
            add_object(f"patita:{pin['nombre']}", verts, faces, leg.get("material", "metal_claro"), pin.get("padre"), None, smooth)
        add_empty(f"pin:{pin['nombre']}", tip, pin.get("padre"))


# ---- build ----------------------------------------------------------------------------------------
SPEC["formas"] = [p for p in SPEC["formas"] if wanted(p)]
SPEC["pines"] = [p for p in SPEC.get("pines", []) if wanted(p)]
SPEC["nodos"] = [n for n in SPEC.get("nodos", []) if wanted(n)]
for name, tspec in SPEC.get("texturas", {}).items():
    make_texture(name, tspec)
for n in SPEC.get("nodos", []):
    if n.get("tipo") == "vacio":
        add_empty(n["nombre"], n["en"], n.get("padre"), n.get("extras"))
for p in SPEC["formas"]:
    shape(p)
    if p.get("extras"):
        EXTRAS[p["nombre"]] = p["extras"]
pins()
root_extras = dict(SPEC.get("extras", {}))
root_extras.update({"pieza": PART_ID, "version": SPEC["version"], "licencia": "MIT"})
if VARIANT:
    root_extras["variante"] = VARIANT
EXTRAS[PART_ID] = {**root_extras, **EXTRAS.get(PART_ID, {})}

bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_yup=True,
    export_apply=True,
    export_extras=False,
    export_cameras=False,
    export_lights=False,
    export_animations=False,
    export_texcoords=True,
    export_normals=True,
    export_tangents=False,
    export_image_format="AUTO",
    export_copyright="FirmLab contributors, MIT",
)
Path(OUT + ".ficha.json").write_text(json.dumps({**SPEC, "id": PART_ID}, ensure_ascii=False, indent=1))
Path(OUT + ".extras.json").write_text(json.dumps({"nodos": EXTRAS, "parametros": PARAMS}, ensure_ascii=False, indent=1))
print(f"PIEZA {PART_ID}: {TRIS} triángulos (Blender), {len(OBJECTS)} nodos")


# ---- the still image: the same camera for every part (iso, orthographic, fitted) -------------------
def still(path: str) -> None:
    import mathutils

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = scene.render.resolution_y = 320
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.75, 0.77, 0.8, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    scene.world = world
    sun = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(40), math.radians(10), math.radians(30))
    COLL.objects.link(sun)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in COLL.objects if o.type == "MESH" for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    centre = (lo + hi) / 2
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    COLL.objects.link(cam)
    # iso: from the front-right, 35° above (front = Blender −y)
    d = Vector((math.sin(math.radians(35)) * math.cos(math.radians(32)), -math.cos(math.radians(35)) * math.cos(math.radians(32)), math.sin(math.radians(32))))
    cam.location = centre + d * 2.0
    cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    inv = cam.matrix_world.inverted()
    corners = [inv @ Vector((x, y, z)) for x in (lo.x, hi.x) for y in (lo.y, hi.y) for z in (lo.z, hi.z)]
    span = max(max(c.x for c in corners) - min(c.x for c in corners), max(c.y for c in corners) - min(c.y for c in corners))
    cam.data.ortho_scale = span * 1.12
    cam.data.clip_end = 10
    scene.camera = cam
    scene.render.filepath = path
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    bpy.ops.render.render(write_still=True)
    _ = mathutils


if IMAGE:
    still(IMAGE)
    print(f"IMAGEN {IMAGE}")
