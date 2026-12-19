"""Run in Blender: lists each imported object (original name from extras.fm, materials as sRGB hex,
size in mm, triangles), to write the classification rules of placas/<id>.json.
  blender -b --factory-startup -P scripts/inspeccionar.py -- <stashed.glb> <out.json>
"""
import json
import sys

import bpy

sys.path.insert(0, "/w/scripts")
from comun import base_hex, fm_name, import_glb  # noqa: E402

src, out = sys.argv[sys.argv.index("--") + 1 :][:2]
import_glb(src)
rows = []
for o in bpy.data.objects:
    row = {"name": fm_name(o), "type": o.type, "parent": fm_name(o.parent) if o.parent else None}
    if o.type == "MESH":
        dims = [round(d, 3) for d in o.dimensions]
        mats = [(s.material.name, base_hex(s.material)) if s.material else None for s in o.material_slots]
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons)
        row.update(dims=dims, mats=mats, tris=tris, loc=[round(v, 2) for v in o.matrix_world.translation])
    rows.append(row)
json.dump(rows, open(out, "w"), indent=1, ensure_ascii=False)
print("INSPECT", len(rows))
