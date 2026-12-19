"""Reads a plain GLB (unpacked: no meshopt, no quantization) outside Blender: python3 -I.

What the inventory (R.1), the validation (R.3) and the metrics need: the node tree with world
transforms, the anchors and their extras, the mesh names, the triangles, materials and textures,
and the bounding box in the board frame (mm). Packed GLBs go through tools-node/desempacar.mjs first.
"""

from __future__ import annotations

import json
import struct
import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

COMPONENT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


@dataclass
class Glb:
    path: Path
    gltf: dict
    binary: bytes
    world: dict[int, np.ndarray] = field(default_factory=dict)

    # ---- reading -------------------------------------------------------------------------------
    @classmethod
    def read(cls, path: str | Path) -> "Glb":
        data = Path(path).read_bytes()
        magic, _version, _length = struct.unpack_from("<III", data, 0)
        if magic != 0x46546C67:
            raise ValueError(f"{path}: not a GLB")
        offset, gltf, binary = 12, None, b""
        while offset < len(data):
            size, kind = struct.unpack_from("<II", data, offset)
            chunk = data[offset + 8 : offset + 8 + size]
            if kind == 0x4E4F534A:
                gltf = json.loads(chunk)
            elif kind == 0x004E4942:
                binary = chunk
            offset += 8 + size
        if gltf is None:
            raise ValueError(f"{path}: no JSON chunk")
        glb = cls(Path(path), gltf, binary)
        glb._walk()
        return glb

    def accessor(self, index: int) -> np.ndarray:
        acc = self.gltf["accessors"][index]
        if "sparse" in acc or "bufferView" not in acc:
            raise ValueError(f"{self.path}: sparse or empty accessor {index} is not supported")
        view = self.gltf["bufferViews"][acc["bufferView"]]
        if view.get("extensions"):
            raise ValueError(f"{self.path}: compressed buffer view; unpack the GLB first")
        dtype = np.dtype(COMPONENT[acc["componentType"]])
        width = WIDTH[acc["type"]]
        start = view.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = view.get("byteStride", 0) or dtype.itemsize * width
        count = acc["count"]
        raw = np.frombuffer(self.binary, dtype=np.uint8, count=stride * (count - 1) + dtype.itemsize * width, offset=start)
        rows = np.lib.stride_tricks.as_strided(raw, shape=(count, dtype.itemsize * width), strides=(stride, 1))
        out = rows.copy().view(dtype).reshape(count, width).astype(np.float64)
        if acc.get("normalized"):
            out /= float(np.iinfo(dtype).max)
        return out

    # ---- the node tree -------------------------------------------------------------------------
    @staticmethod
    def local(node: dict) -> np.ndarray:
        if "matrix" in node:
            return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
        t = np.array(node.get("translation", [0, 0, 0]), dtype=np.float64)
        x, y, z, w = node.get("rotation", [0, 0, 0, 1])
        s = np.array(node.get("scale", [1, 1, 1]), dtype=np.float64)
        r = np.array(
            [
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ]
        )
        m = np.eye(4)
        m[:3, :3] = r * s
        m[:3, 3] = t
        return m

    def _walk(self) -> None:
        nodes = self.gltf.get("nodes", [])
        scene = self.gltf.get("scenes", [{}])[self.gltf.get("scene", 0)]
        stack = [(i, np.eye(4)) for i in scene.get("nodes", [])]
        while stack:
            i, parent = stack.pop()
            m = parent @ self.local(nodes[i])
            self.world[i] = m
            stack.extend((c, m) for c in nodes[i].get("children", []))

    def nodes(self) -> list[dict]:
        return self.gltf.get("nodes", [])

    def position(self, i: int) -> list[float]:
        return [float(v) for v in self.world[i][:3, 3]]

    # ---- what the platform relies on ----------------------------------------------------------
    def anchors(self) -> dict[str, dict]:
        """anchor:<id> → its world position (mm) and extras.lights."""
        out = {}
        for i, n in enumerate(self.nodes()):
            name = n.get("name", "")
            if name.startswith("anchor:") and i in self.world:
                out[name] = {"at": self.position(i), "lights": list((n.get("extras") or {}).get("lights", []))}
        return out

    def named(self) -> list[str]:
        return sorted({n["name"] for n in self.nodes() if n.get("name")})

    def bbox(self, skip_prefix: tuple[str, ...] = ("occluder:",)) -> tuple[list[float], list[float]]:
        lo = np.full(3, np.inf)
        hi = np.full(3, -np.inf)
        for i, n in enumerate(self.nodes()):
            if "mesh" not in n or i not in self.world or n.get("name", "").startswith(skip_prefix):
                continue
            m = self.world[i]
            for prim in self.gltf["meshes"][n["mesh"]]["primitives"]:
                p = self.accessor(prim["attributes"]["POSITION"])
                w = p @ m[:3, :3].T + m[:3, 3]
                lo = np.minimum(lo, w.min(axis=0))
                hi = np.maximum(hi, w.max(axis=0))
        return lo.tolist(), hi.tolist()

    def triangles(self) -> int:
        """Triangles drawn: each mesh counted once per node that uses it."""
        total = 0
        for i, n in enumerate(self.nodes()):
            if "mesh" not in n or i not in self.world:
                continue
            for prim in self.gltf["meshes"][n["mesh"]]["primitives"]:
                if prim.get("mode", 4) != 4:
                    continue
                if "indices" in prim:
                    total += self.gltf["accessors"][prim["indices"]]["count"] // 3
                else:
                    total += self.gltf["accessors"][prim["attributes"]["POSITION"]]["count"] // 3
        return total

    def summary(self) -> dict:
        lo, hi = self.bbox()
        images = self.gltf.get("images", [])
        return {
            "file": self.path.name,
            "bytes": self.path.stat().st_size,
            "triangles": self.triangles(),
            "meshes": len(self.gltf.get("meshes", [])),
            "nodes": len(self.nodes()),
            "materials": len(self.gltf.get("materials", [])),
            "textures": len(self.gltf.get("textures", [])),
            "images": len(images),
            "extensions": sorted(self.gltf.get("extensionsUsed", [])),
            "bbox_mm": {"min": [round(v, 3) for v in lo], "max": [round(v, 3) for v in hi]},
            "size_mm": [round(b - a, 3) for a, b in zip(lo, hi)],
            "extras": self.gltf.get("extras", {}),
            "copyright": self.gltf.get("asset", {}).get("copyright"),
        }


def main() -> None:
    for path in sys.argv[1:]:
        glb = Glb.read(path)
        print(json.dumps({**glb.summary(), "anchors": len(glb.anchors())}, ensure_ascii=False))


if __name__ == "__main__":
    main()
