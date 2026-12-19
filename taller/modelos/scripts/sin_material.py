"""FirmLab Etapa 20.7: drops from a GLB the primitives drawn with one material (the light model of the
IM-V2 does without its copper pads as geometry: 161k of its 296k triangles; the mask and its baked
light still show the board). Only the JSON changes; gltfpack then drops the unused data.
   python3 -I scripts/sin_material.py <in.glb> <out.glb> <material name prefix>"""

import json
import struct
import sys


def main() -> int:
    src, out, prefix = sys.argv[1:4]
    with open(src, "rb") as f:
        data = f.read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20 : 20 + n])
    mats = [m.get("name", "") for m in g.get("materials", [])]
    dropped = 0
    empty = set()
    for i, mesh in enumerate(g["meshes"]):
        keep = [p for p in mesh["primitives"] if not mats[p.get("material", 0)].startswith(prefix)]
        dropped += len(mesh["primitives"]) - len(keep)
        if keep:
            mesh["primitives"] = keep
        else:
            empty.add(i)
    # A mesh left with nothing: its nodes stay (names and places), without the mesh.
    for node in g["nodes"]:
        if node.get("mesh") in empty:
            del node["mesh"]
    print(f"sin_material: {dropped} primitives with {prefix}* dropped")
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    rest = data[20 + n :]
    with open(out, "wb") as f:
        f.write(data[:8] + struct.pack("<I", 20 + len(js) + len(rest)))
        f.write(struct.pack("<I", len(js)) + b"JSON" + js + rest)
    return 0


if __name__ == "__main__":
    sys.exit(main())
