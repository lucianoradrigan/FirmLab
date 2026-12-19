"""FirmLab Etapa 20.7: the light model without the clearcoat layer (its second specular lobe costs
every pixel twice when drawing in software). Only the material JSON changes; geometry, nodes and
extras stay byte for byte.   python3 -I scripts/sin_barniz.py <in.glb> <out.glb>"""

import json
import struct
import sys


def main() -> int:
    src, out = sys.argv[1:3]
    with open(src, "rb") as f:
        data = f.read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20 : 20 + n])
    for m in g.get("materials", []):
        ext = m.get("extensions", {})
        ext.pop("KHR_materials_clearcoat", None)
        if not ext:
            m.pop("extensions", None)
    for key in ("extensionsUsed", "extensionsRequired"):
        if key in g:
            g[key] = [e for e in g[key] if e != "KHR_materials_clearcoat"]
            if not g[key]:
                del g[key]
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    rest = data[20 + n :]
    total = 12 + 8 + len(js) + len(rest)
    with open(out, "wb") as f:
        f.write(data[:4] + struct.pack("<I", struct.unpack("<I", data[4:8])[0]) + struct.pack("<I", total))
        f.write(struct.pack("<I", len(js)) + b"JSON" + js + rest)
    return 0


if __name__ == "__main__":
    sys.exit(main())
