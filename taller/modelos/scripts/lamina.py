"""FirmLab Etapa 28A.5: the review sheet: every delivered part at the same scale, next to the light Uno.

  blender -b --factory-startup -P scripts/lamina.py -- <out.png> <uno-lite.glb (unpacked, mm)> <part.glb>…

The Uno is in mm (board frame) and is scaled to metres; the parts are already in metres. They are laid
out on a plain table: the Uno and the 830 breadboard at the back, the parts in rows in front.
"""
import math
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1 :]
out, uno, parts = args[0], args[1], args[2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def load(path: str, scale: float = 1.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    holder = bpy.data.objects.new(path.rsplit("/", 1)[-1], None)
    scene.collection.objects.link(holder)
    for r in roots:
        r.parent = holder
    holder.scale = (scale, scale, scale)
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return holder, lo, hi


def place(holder, lo, hi, x, y):
    """Put the object's footprint with its back-left corner at (x, y) (Blender, m) on z = 0."""
    holder.location += Vector((x - lo.x, y - hi.y, -lo.z))


u, lo, hi = load(uno, 0.001)
place(u, lo, hi, -0.08, 0.06)
x, y, row_h = 0.0, 0.06, 0.0
bb = [p for p in parts if "protoboard-830" in p]
rest = [p for p in parts if p not in bb]
for p in bb:
    h, lo, hi = load(p)
    place(h, lo, hi, 0.0, 0.06)
x, y = -0.08, -0.025
rest.sort(key=lambda p: ("keypad" in p, "servo" in p or "lcd" in p, p))
for p in rest:
    h, lo, hi = load(p)
    w, d = hi.x - lo.x, hi.y - lo.y
    if x + w > 0.175:
        x, y = -0.08, y - row_h - 0.012
        row_h = 0
    place(h, lo, hi, x, y)
    x += w + 0.01
    row_h = max(row_h, d)

bpy.ops.mesh.primitive_plane_add(size=1.2, location=(0.04, -0.04, -0.0002))
table = bpy.context.object
m = bpy.data.materials.new("mesa")
m.use_nodes = True
m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.62, 0.64, 0.67, 1)
table.data.materials.append(m)
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 48
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1600, 1600
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.8, 0.82, 0.85, 1)
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
scene.world = world
sun = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
sun.data.energy = 3.0
sun.rotation_euler = (math.radians(35), math.radians(15), math.radians(25))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 0.33
centre = Vector((0.048, -0.075, 0.0))
d = Vector((0.0, -math.cos(math.radians(62)), math.sin(math.radians(62))))
cam.location = centre + d * 1.0
cam.rotation_euler = (-d).to_track_quat("-Z", "Y").to_euler()
cam.data.clip_end = 5
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.filepath = out
bpy.ops.render.render(write_still=True)
print("LAMINA", out)
