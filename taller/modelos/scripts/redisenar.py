"""R.3: the generic redesign, run inside Blender. One script for every board; each board's
differences live in placas/<id>.json (rules, mask colour, bevel, bake).

  blender -b --factory-startup -P scripts/redisenar.py -- <placas/id.json> <in.stash.glb> <out.glb> <report.json>

1. Imports the unpacked GLB (tools-node/desempacar.mjs --stash: each node carries its original
   name and extras in extras.fm) and records the named nodes, their world positions and the box.
2. Classifies every material slot of every mesh into a part of the style guide, by the rules of
   the board's config (ancestor names, original colour). What no rule takes is left neutral and reported.
3. Assigns the library materials of estilo/materiales.json (shared, one per part and colour).
4. Bevels and smooths only the objects the config names. Never moves or rescales anything.
5. Bakes ambient occlusion of the main PCB surfaces into a texture (glTF occlusionTexture), on a
   UV map of its own projected from above (or below).
6. Exports a GLB with node extras (names and extras are restored afterwards by restaurar.py).
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import time

import bmesh
import bpy

sys.path.insert(0, "/w/scripts")
from comun import base_hex, fm_name, hex_to_lin, import_glb  # noqa: E402

CONFIG, SRC, OUT, REPORT = sys.argv[sys.argv.index("--") + 1 :][:4]
cfg = json.load(open(CONFIG))
lib = json.load(open("/w/estilo/materiales.json"))["piezas"]
report: dict = {"board": cfg["id"], "classified": {}, "unclassified": [], "baked": [], "beveled": [], "timings": {}}
t0 = time.time()

import_glb(SRC)
report["timings"]["import_s"] = round(time.time() - t0, 1)


def ancestors(o) -> list[str]:
    names = []
    while o is not None:
        n = fm_name(o)
        if n:
            names.append(n)
        o = o.parent
    return names


def close(a: str, b: str, tol: int = 6) -> bool:
    a, b = a.lstrip("#"), b.lstrip("#")
    return all(abs(int(a[i : i + 2], 16) - int(b[i : i + 2], 16)) <= tol for i in (0, 2, 4))


def rule_for(names: list[str], colour: str | None) -> str | None:
    for r in cfg["reglas"]:
        if "padre" in r and not any(re.search(r["padre"], n) for n in names):
            continue
        if "color" in r and not (colour and any(close(colour, c) for c in r["color"])):
            continue
        piece = r["pieza"]
        return cfg.get(piece, piece) if piece == "acabado_pads" else piece
    return None


# ---- the material library ----------------------------------------------------------------------
made: dict[str, bpy.types.Material] = {}


def principled(m: bpy.types.Material):
    m.use_nodes = True
    return next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")


def library(piece: str, original: str | None, original_mat=None) -> bpy.types.Material:
    spec = lib[piece]
    base = spec["base"]
    if base == "textura" and original_mat is not None:
        # Keep the part's own texture (a drawn silkscreen, a printed label): only the finish changes.
        key = f"fm:{piece}:{original_mat.name}"
        if key in made:
            return made[key]
        m = original_mat.copy()
        m.name = key
        b = principled(m)
        b.inputs["Metallic"].default_value = spec["metalico"]
        b.inputs["Roughness"].default_value = spec["rugosidad"]
        if spec.get("barniz"):
            b.inputs["Coat Weight"].default_value = spec["barniz"]
            b.inputs["Coat Roughness"].default_value = spec.get("barniz_rugosidad", 0.3)
        made[key] = m
        return m
    if base == "textura":
        base = original or "#808080"
    if base == "placa":
        base = cfg["color_placa"]
    elif base == "conservar":
        base = original or "#808080"
    # Sidedness comes from the original material (glTF doubleSided ↔ Blender backface culling off):
    # a new Blender material is double-sided by default, and that doubles the faces a software
    # renderer rasterizes (the Uno went from 16 to 10 FPS in SwiftShader). CAD shells stay as they were.
    cull = bool(original_mat.use_backface_culling) if original_mat is not None else True
    key = f"fm:{piece}:{base}" + ("" if cull else ":2c")
    if key in made:
        return made[key]
    m = bpy.data.materials.new(key)
    m.use_backface_culling = cull
    b = principled(m)
    b.inputs["Base Color"].default_value = (*hex_to_lin(base), 1.0)
    b.inputs["Metallic"].default_value = spec["metalico"]
    b.inputs["Roughness"].default_value = spec["rugosidad"]
    if spec.get("barniz"):
        b.inputs["Coat Weight"].default_value = spec["barniz"]
        b.inputs["Coat Roughness"].default_value = spec.get("barniz_rugosidad", 0.3)
    if spec.get("emision"):
        b.inputs["Emission Color"].default_value = (*hex_to_lin(base), 1.0)
        b.inputs["Emission Strength"].default_value = spec["emision"]
    made[key] = m
    return m


# ---- 2 and 3: classify and assign ----------------------------------------------------------------
# FirmLab Etapa 25: instances that share a mesh but need different materials (the Uno's yellow and
# green LEDs are one KiCad model) get their own copy of it: "separar" is a regex on ancestor names.
if cfg.get("separar"):
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        if o.data.users > 1 and any(re.search(cfg["separar"], n) for n in ancestors(o)):
            o.data = o.data.copy()
done_data: set[tuple[str, int]] = set()
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    names = ancestors(o)
    tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
    for i, slot in enumerate(o.material_slots):
        if (o.data.name, i) in done_data:
            continue
        done_data.add((o.data.name, i))
        colour = base_hex(slot.material)
        piece = rule_for(names, colour)
        if piece is None:
            report["unclassified"].append({"names": names[:2], "colour": colour, "tris": tris})
            piece = "neutro"
        slot_tris = sum(len(p.vertices) - 2 for p in o.data.polygons if p.material_index == i)
        report["classified"][piece] = report["classified"].get(piece, 0) + slot_tris
        o.data.materials[i] = library(piece, colour, slot.material)
report["timings"]["classify_s"] = round(time.time() - t0, 1)

# ---- 4: bevel and smoothing, only where the config says ----------------------------------------
geo = cfg.get("geometria", {})
for o in [o for o in bpy.data.objects if o.type == "MESH"]:
    names = ancestors(o)
    if geo.get("bisel_mm") and any(re.search(p, n) for p in geo.get("bisel_objetos", []) for n in names):
        if o.data.users > 1:
            o.data = o.data.copy()
        # The importer splits faces where normals split, so a box has no shared edges to bevel:
        # weld coincident vertices first (positions unchanged).
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bm.to_mesh(o.data)
        bm.free()
        mod = o.modifiers.new("bisel", "BEVEL")
        mod.width = geo["bisel_mm"]
        mod.segments = 2
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        mod.harden_normals = True
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.modifier_apply(modifier=mod.name)
        report["beveled"].append(names[0])
    if geo.get("suavizar"):
        o.data.shade_smooth()
        if hasattr(o.data, "set_sharp_from_angle"):
            o.data.set_sharp_from_angle(angle=math.radians(35))
report["timings"]["geometry_s"] = round(time.time() - t0, 1)


# ---- 5: ambient occlusion baked into the PCB's own texture --------------------------------------
def occlusion_group() -> bpy.types.NodeTree:
    """The node group Blender's glTF exporter reads the occlusion texture from."""
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def planar_uv(o, side: str) -> None:
    """A UV map 'ao' projecting the board from above (or below): the faces facing the other way and
    the edges go to one corner texel, which stays unoccluded (white)."""
    me = o.data
    me.uv_layers.new(name="ao")
    me.uv_layers.active = me.uv_layers["ao"]
    bm = bmesh.new()
    bm.from_mesh(me)
    uv = bm.loops.layers.uv["ao"]
    mw = o.matrix_world
    pts = [mw @ v.co for v in bm.verts]
    xs, ys = [p.x for p in pts], [p.y for p in pts]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    up = 1 if side == "arriba" else -1
    for f in bm.faces:
        n = (mw.to_3x3() @ f.normal).normalized()
        facing = n.z * up > 0.5
        for loop in f.loops:
            if facing:
                p = mw @ loop.vert.co
                u = (p.x - x0) / (x1 - x0)
                v = (p.y - y0) / (y1 - y0)
                loop[uv].uv = (u if up > 0 else 1 - u, v)
            else:
                loop[uv].uv = (0.0005, 0.0005)
    bm.to_mesh(me)
    bm.free()


bake = cfg.get("horneado")
if bake:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = bake.get("muestras", 32)
    scene.render.bake.margin = 6
    if scene.world is None:
        scene.world = bpy.data.worlds.new("World")
    scene.world.light_settings.distance = bake.get("distancia_mm", 5)
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        names = ancestors(o)
        # Each baked surface: {"nombre": regex on its names, "lado": "arriba" | "abajo"}.
        target = next((t for t in bake["objetos"] if any(re.search(t["nombre"], n) for n in names)), None)
        if target is None:
            continue
        if o.data.users > 1:
            o.data = o.data.copy()
        side = target.get("lado", "arriba")
        planar_uv(o, side)
        name = re.sub(r"[^A-Za-z0-9_-]", "_", names[0])
        img = bpy.data.images.new(f"ao_{name}", bake["px"], bake["px"], alpha=False)
        img.generated_color = (1, 1, 1, 1)
        img.colorspace_settings.name = "Non-Color"
        # The PCB gets its own copy of its material, carrying its occlusion texture.
        for i, slot in enumerate(o.material_slots):
            m = slot.material.copy()
            m.name = f"{slot.material.name}:ao:{name}"
            o.data.materials[i] = m
            nt = m.node_tree
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = img
            uvn = nt.nodes.new("ShaderNodeUVMap")
            uvn.uv_map = "ao"
            nt.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
            sep = nt.nodes.new("ShaderNodeSeparateColor")
            nt.links.new(tex.outputs["Color"], sep.inputs["Color"])
            grp = nt.nodes.new("ShaderNodeGroup")
            grp.node_tree = occlusion_group()
            nt.links.new(sep.outputs["Red"], grp.inputs["Occlusion"])
            nt.nodes.active = tex
        # The bake depends only on the geometry: FM_REUSAR=1 takes the last one (materials-only iterations).
        cache = os.path.join(os.path.dirname(OUT), f"ao_{name}.png")
        tb = time.time()
        if os.environ.get("FM_REUSAR") == "1" and os.path.exists(cache):
            cached = bpy.data.images.load(cache)
            img.pixels[:] = cached.pixels[:]
            reused = True
        else:
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type="AO", margin=6, use_clear=False)
            img.filepath_raw = cache
            img.file_format = "PNG"
            img.save()
            reused = False
        img.file_format = "JPEG"
        report["baked"].append({"object": names[0], "side": side, "px": bake["px"], "s": round(time.time() - tb, 1), "reused": reused})
report["timings"]["bake_s"] = round(time.time() - t0, 1)

# ---- 6: export ------------------------------------------------------------------------------------
# Unused imported materials and images must not travel.
for m in list(bpy.data.materials):
    if m.users == 0:
        bpy.data.materials.remove(m)
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_extras=True,
    export_yup=True,
    export_apply=False,
    export_texcoords=True,
    export_normals=True,
    export_tangents=False,
    export_materials="EXPORT",
    export_image_format="JPEG",
    export_jpeg_quality=bake.get("calidad_jpeg", 85) if bake else 85,
    export_cameras=False,
    export_lights=False,
    export_draco_mesh_compression_enable=False,
)
report["timings"]["total_s"] = round(time.time() - t0, 1)
json.dump(report, open(REPORT, "w"), indent=1, ensure_ascii=False)
print("REDISENO", cfg["id"], json.dumps(report["classified"]), "unclassified", len(report["unclassified"]))
