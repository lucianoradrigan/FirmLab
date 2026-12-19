"""FirmLab Etapa 20.7: the light model's textures at most <px> (default 1024), so a software renderer
samples a quarter of the texels. The JPEG/PNG images are resized (Pillow) and buffer 0 is re-laid
out; every other byte stays.   python3 -I scripts/texturas_1024.py <in.glb> <out.glb> [px]"""

import io
import json
import struct
import sys

from PIL import Image


def main() -> int:
    src, out = sys.argv[1:3]
    px = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
    with open(src, "rb") as f:
        data = f.read()
    n = struct.unpack("<I", data[12:16])[0]
    g = json.loads(data[20 : 20 + n])
    bin_start = 20 + n + 8
    bin_len = struct.unpack("<I", data[20 + n : 24 + n])[0]
    binary = data[bin_start : bin_start + bin_len]
    images = {img["bufferView"]: img for img in g.get("images", []) if "bufferView" in img}
    views = g["bufferViews"]
    # Every range of buffer 0: a plain view's, or a meshopt view's compressed data (its extension
    # names buffer 0 while the view itself names the fallback buffer).
    refs = []
    for i, v in enumerate(views):
        ext = v.get("extensions", {}).get("EXT_meshopt_compression")
        if ext is not None and ext.get("buffer", 0) == 0:
            refs.append((None, ext))
        elif ext is None and v.get("buffer", 0) == 0:
            refs.append((i, v))
    refs.sort(key=lambda r: r[1].get("byteOffset", 0))
    new = bytearray()
    for i, v in refs:
        chunk = binary[v.get("byteOffset", 0) : v.get("byteOffset", 0) + v["byteLength"]]
        if i in images:
            im = Image.open(io.BytesIO(chunk))
            if max(im.size) > px:
                im.thumbnail((px, px), Image.Resampling.LANCZOS)
                buf = io.BytesIO()
                fmt = "JPEG" if images[i].get("mimeType") == "image/jpeg" else "PNG"
                im.save(buf, fmt, **({"quality": 88} if fmt == "JPEG" else {}))
                chunk = buf.getvalue()
        new += b"\0" * (-len(new) % 4)
        v["byteOffset"] = len(new)
        v["byteLength"] = len(chunk)
        new += chunk
    new += b"\0" * (-len(new) % 4)
    g["buffers"][0]["byteLength"] = len(new)
    js = json.dumps(g, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(new)
    with open(out, "wb") as f:
        f.write(data[:8] + struct.pack("<I", total))
        f.write(struct.pack("<I", len(js)) + b"JSON" + js)
        f.write(struct.pack("<I", len(new)) + b"BIN\0" + bytes(new))
    return 0


if __name__ == "__main__":
    sys.exit(main())
