"""Puts back what Blender's glTF round trip and gltfpack change (python3 -I, outside Blender).

  restaurar.py nombres <exported.glb> <out.glb>
      each node's original name and extras from extras.fm (tools-node/desempacar.mjs --stash):
      exact names (Blender cuts them at 63 bytes and makes repeats unique) and exact extras
      (anchor lights as arrays). Unnamed nodes stay unnamed, so gltfpack may merge them.
  restaurar.py raiz <packed.glb> <original.glb> <out.glb> [occlusion strength] [note]
      the asset copyright and the top-level extras of the original (gltfpack drops them, as
      FirmLab's step_board.py stamp and pi5_cad.py stamp restore), the occlusion strength, and a
      note of the redesign in extras.redesign.
  restaurar.py marco <in.glb> <out.glb> <width mm> <height mm> <copyright>
      the frame data of a drawn board exported from the viewer (scripts/exportar-dibujo.mjs).
"""

from __future__ import annotations

import json
import struct
import sys
from pathlib import Path


def read(path: str) -> tuple[dict, bytes]:
    data = Path(path).read_bytes()
    offset, gltf, binary = 12, None, b""
    while offset < len(data):
        size, kind = struct.unpack_from("<II", data, offset)
        chunk = data[offset + 8 : offset + 8 + size]
        if kind == 0x4E4F534A:
            gltf = json.loads(chunk)
        elif kind == 0x004E4942:
            binary = chunk
        offset += 8 + size
    assert gltf is not None, path
    return gltf, binary


def write(path: str, gltf: dict, binary: bytes) -> None:
    js = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
    js += b" " * (-len(js) % 4)
    binary += b"\0" * (-len(binary) % 4)
    chunks = struct.pack("<II", len(js), 0x4E4F534A) + js
    if binary:
        chunks += struct.pack("<II", len(binary), 0x004E4942) + binary
    Path(path).write_bytes(struct.pack("<III", 0x46546C67, 2, 12 + len(chunks)) + chunks)


def names(src: str, out: str) -> None:
    gltf, binary = read(src)
    restored = 0
    for node in gltf.get("nodes", []):
        extras = node.get("extras") or {}
        raw = extras.pop("fm", None)
        if raw is None:
            continue
        orig = json.loads(raw)
        if orig.get("name"):
            node["name"] = orig["name"]
        else:
            node.pop("name", None)
        if orig.get("extras"):
            node["extras"] = orig["extras"]
        else:
            node.pop("extras", None)
        restored += 1
    # Blender's own extras on meshes and materials carry nothing the platform reads.
    for kind in ("meshes", "materials", "scenes"):
        for item in gltf.get(kind, []):
            item.pop("extras", None)
    write(out, gltf, binary)
    print(f"nombres: {restored} nodos restaurados → {out}")


def root(src: str, original: str, out: str, strength: float | None, note: str | None) -> None:
    gltf, binary = read(src)
    orig, _ = read(original)
    copyright_ = orig.get("asset", {}).get("copyright")
    if copyright_:
        gltf.setdefault("asset", {})["copyright"] = copyright_
    extras = dict(orig.get("extras") or {})
    if note:
        extras["redesign"] = note
    if extras:
        gltf["extras"] = extras
    if strength is not None:
        for m in gltf.get("materials", []):
            if "occlusionTexture" in m:
                m["occlusionTexture"]["strength"] = strength
    write(out, gltf, binary)
    print(f"raiz: copyright={'sí' if copyright_ else 'no'}, extras={sorted(extras)} → {out}")


def frame(src: str, out: str, width: float, height: float, copyright_: str) -> None:
    """A drawn board exported by scripts/exportar-dibujo.mjs: the frame data a FirmLab model carries."""
    gltf, binary = read(src)
    gltf.setdefault("asset", {})["copyright"] = copyright_
    gltf["extras"] = {"units": "mm", "frame": "board", "width": width, "height": height}
    write(out, gltf, binary)
    print(f"marco: {width} × {height} mm → {out}")


if __name__ == "__main__":
    mode, *args = sys.argv[1:]
    if mode == "nombres":
        names(*args)
    elif mode == "raiz":
        src, original, out, *rest = args
        root(src, original, out, float(rest[0]) if rest else None, rest[1] if len(rest) > 1 else None)
    elif mode == "marco":
        src, out, width, height, copyright_ = args
        frame(src, out, float(width), float(height), copyright_)
    else:
        raise SystemExit(__doc__)
