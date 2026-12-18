"""Etapa 25.3: a pack's callout anchors from its model's anchor:<part> nodes.

    python3 -I tools/board3d/anchors_from_glb.py packs/boards/<id>

For a model built outside this repository (the Raspberry Pi Zero 2 W, in the 3D workshop), the
model is the source: each parts[].anchor of board.json becomes the translation of the model's
anchor:<id> node, so the point and the component it lights are the same (models.test.ts).
"""
from __future__ import annotations

import json
import struct
import sys
from pathlib import Path


def main(folder: str) -> None:
    pack_path = Path(folder) / "board.json"
    pack = json.loads(pack_path.read_text(encoding="utf-8"))
    data = (Path(folder) / pack["model3d"]["src"]).read_bytes()
    n = struct.unpack("<I", data[12:16])[0]
    nodes = json.loads(data[20 : 20 + n])["nodes"]
    at = {nd["name"][len("anchor:"):]: nd["translation"] for nd in nodes if nd.get("name", "").startswith("anchor:")}
    for p in pack["parts"]:
        p["anchor"] = [round(v, 3) for v in at[p["id"]]]
    pack_path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{len(pack['parts'])} anchors from {pack['model3d']['src']}")


if __name__ == "__main__":
    main(sys.argv[1])
