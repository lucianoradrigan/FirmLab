"""Helpers shared by the Blender scripts (import, original names, colours)."""
import json

import bpy


def import_glb(path: str) -> None:
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    # Keep the file's own normals (CAD tessellations), one object per glTF node.
    bpy.ops.import_scene.gltf(filepath=path, import_shading="NORMALS", merge_vertices=False)


def fm(o) -> dict:
    """The node's original name and extras (tools-node/desempacar.mjs --stash)."""
    raw = o.get("fm") if o is not None else None
    return json.loads(raw) if isinstance(raw, str) else {"name": o.name if o else "", "extras": {}}


def fm_name(o) -> str:
    return fm(o).get("name") or ""


def lin_to_srgb(c: float) -> float:
    return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def srgb_to_lin(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_lin(h: str) -> tuple[float, float, float]:
    h = h.lstrip("#")
    return tuple(srgb_to_lin(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4))


def base_hex(m) -> str | None:
    """A material's base colour as sRGB hex (its Principled BSDF, or the viewport colour)."""
    if m is None:
        return None
    col = None
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                col = n.inputs["Base Color"].default_value
                break
    if col is None:
        col = m.diffuse_color
    return "#" + "".join(f"{round(max(0, min(1, lin_to_srgb(c))) * 255):02x}" for c in col[:3])
