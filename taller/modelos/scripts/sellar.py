"""FirmLab Etapa 25.3: the root facts FirmLab reads from a model built in Blender (python3 -I).

  sellar.py <in.glb> <out.glb> <width mm> <height mm> <copyright>

Blender writes no root extras: this adds {units: mm, frame: board, width, height} and
asset.copyright, as tools/board3d/step_board.py stamp does for a CAD model.
"""
import json
import struct
import sys
from pathlib import Path

src, out, width, height, copyright_ = sys.argv[1:6]
data = Path(src).read_bytes()
n = struct.unpack("<I", data[12:16])[0]
gltf, rest = json.loads(data[20 : 20 + n]), data[20 + n :]
gltf["extras"] = {"units": "mm", "frame": "board", "width": float(width), "height": float(height)}
gltf["asset"]["copyright"] = copyright_
js = json.dumps(gltf, separators=(",", ":")).encode()
js += b" " * ((-len(js)) % 4)
Path(out).write_bytes(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack("<II", len(js), 0x4E4F534A) + js + rest)
print(f"{out}: {len(gltf['nodes'])} nodes, extras and copyright set")
