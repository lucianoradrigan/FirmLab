"""FirmLab Etapa 28A: puts each named node's extras into a part's GLB (python3 -I).

  extras_pieza.py <in.glb> <extras.json> <out.glb>

extras.json is what scripts/pieza.py writes next to the GLB: {"nodos": {node name: extras}}.
"""
import json
import struct
import sys
from pathlib import Path

src, extras_path, out = sys.argv[1:4]
data = Path(src).read_bytes()
n = struct.unpack("<I", data[12:16])[0]
gltf, rest = json.loads(data[20 : 20 + n]), data[20 + n :]
extras = json.loads(Path(extras_path).read_text())["nodos"]
found = set()
for node in gltf["nodes"]:
    if node.get("name") in extras:
        node["extras"] = extras[node["name"]]
        found.add(node["name"])
missing = set(extras) - found
if missing:
    sys.exit(f"{src}: no node for {sorted(missing)}")
js = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode()
js += b" " * ((-len(js)) % 4)
Path(out).write_bytes(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + len(rest)) + struct.pack("<II", len(js), 0x4E4F534A) + js + rest)
print(f"{out}: extras on {len(found)} nodes")
