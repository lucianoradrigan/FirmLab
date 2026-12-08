"""A tiny GLB writer for board models drawn from their mechanical drawings (Etapa 11.1, 11.8).

No dependencies: boxes and cylinders, one material per colour, one node per component. Units are
millimetres; the axes follow docs/board-kit.md: x along the board (left → right on the top view),
y up (the PCB's top face is y = 0), z across (top edge of the top view → bottom edge). The scene's
origin is the board's centre, so a component at (x, y) mm from the top-left corner sits at
(x − W/2, ·, y − H/2).

Every component is a named node (`part:<id>`); empty nodes mark where callouts point
(`anchor:<part>`), each header's pin 1 (`pin1:<header>`) and the mounting holes (`hole:<n>`), so
a test can read them back and check them against the board's data (tests in tools/board3d).
"""
from __future__ import annotations

import json
import math
import struct
from dataclasses import dataclass, field


@dataclass
class Mesh:
    positions: list[float] = field(default_factory=list)
    normals: list[float] = field(default_factory=list)
    indices: list[int] = field(default_factory=list)

    def quad(self, a, b, c, d, n) -> None:
        base = len(self.positions) // 3
        for p in (a, b, c, d):
            self.positions += p
            self.normals += n
        self.indices += [base, base + 1, base + 2, base, base + 2, base + 3]


def box(sx: float, sy: float, sz: float) -> Mesh:
    """A box centred on x and z, from y = 0 up to y = sy."""
    x, z = sx / 2, sz / 2
    m = Mesh()
    m.quad([-x, sy, -z], [-x, sy, z], [x, sy, z], [x, sy, -z], [0, 1, 0])
    m.quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], [0, -1, 0])
    m.quad([-x, 0, z], [x, 0, z], [x, sy, z], [-x, sy, z], [0, 0, 1])
    m.quad([x, 0, -z], [-x, 0, -z], [-x, sy, -z], [x, sy, -z], [0, 0, -1])
    m.quad([x, 0, z], [x, 0, -z], [x, sy, -z], [x, sy, z], [1, 0, 0])
    m.quad([-x, 0, -z], [-x, 0, z], [-x, sy, z], [-x, sy, -z], [-1, 0, 0])
    return m


def cylinder(r: float, h: float, segments: int = 20) -> Mesh:
    """A vertical cylinder centred on x and z, from y = 0 up to y = h."""
    m = Mesh()
    ring = [(r * math.cos(2 * math.pi * i / segments), r * math.sin(2 * math.pi * i / segments)) for i in range(segments)]
    for i in range(segments):
        (x0, z0), (x1, z1) = ring[i], ring[(i + 1) % segments]
        nx, nz = (x0 + x1) / 2 / r, (z0 + z1) / 2 / r
        m.quad([x0, 0, z0], [x0, h, z0], [x1, h, z1], [x1, 0, z1], [nx, 0, nz])
        base = len(m.positions) // 3
        m.positions += [0, h, 0, x1, h, z1, x0, h, z0]
        m.normals += [0, 1, 0] * 3
        m.indices += [base, base + 1, base + 2]
    return m


@dataclass
class Board:
    width: float
    height: float
    nodes: list[dict] = field(default_factory=list)
    meshes: list[tuple[Mesh, str]] = field(default_factory=list)
    colours: dict[str, int] = field(default_factory=dict)

    def at(self, x: float, y: float, z: float = 0.0) -> list[float]:
        """Scene coordinates of a point x, y mm from the top-left corner, z mm above the PCB top."""
        return [round(x - self.width / 2, 4), round(z, 4), round(y - self.height / 2, 4)]

    def add(self, name: str, mesh: Mesh, colour: str, x: float, y: float, z: float = 0.0) -> None:
        self.meshes.append((mesh, colour))
        self.nodes.append({"name": name, "mesh": len(self.meshes) - 1, "translation": self.at(x, y, z)})

    def part(self, pid: str, colour: str, x0: float, y0: float, x1: float, y1: float, h: float, z: float = 0.0) -> None:
        """A box over the rectangle (x0, y0)–(x1, y1) mm on the top view, h mm tall."""
        self.add(f"part:{pid}", box(abs(x1 - x0), h, abs(y1 - y0)), colour, (x0 + x1) / 2, (y0 + y1) / 2, z)

    def marker(self, name: str, x: float, y: float, z: float = 0.0, lights: list[str] | None = None) -> None:
        """An empty node at a point. `lights`: the component nodes a callout there lights up."""
        node: dict = {"name": name, "translation": self.at(x, y, z)}
        if lights:
            node["extras"] = {"lights": lights}
        self.nodes.append(node)

    def header(self, hid: str, pins: list[tuple[float, float]], colour: str = "#1b1b1b", h: float = 8.5, female: bool = True) -> None:
        """A row (or block) of 2.54 mm pins; the first is pin 1. Female headers are one black body."""
        xs, ys = [p[0] for p in pins], [p[1] for p in pins]
        if female:
            self.part(f"header-{hid}", colour, min(xs) - 1.27, min(ys) - 1.27, max(xs) + 1.27, max(ys) + 1.27, h)
            for i, (x, y) in enumerate(pins):
                self.add(f"socket:{hid}:{i + 1}", box(1.0, 0.05, 1.0), "#3a3a3a", x, y, h)
        else:
            self.part(f"header-{hid}", colour, min(xs) - 1.27, min(ys) - 1.27, max(xs) + 1.27, max(ys) + 1.27, 2.5)
            for i, (x, y) in enumerate(pins):
                self.add(f"pin:{hid}:{i + 1}", box(0.64, 6.0, 0.64), "#c9a64a", x, y, 2.5)
        self.marker(f"pin1:{hid}", pins[0][0], pins[0][1], h if female else 8.5)

    def hole(self, n: int, x: float, y: float, diameter: float) -> None:
        self.add(f"hole:{n}", cylinder(diameter / 2, 0.05, 24), "#d8d8d8", x, y, 0.0)
        self.marker(f"holecentre:{n}", x, y)

    def glb(self) -> bytes:
        buffers = bytearray()
        accessors, views, meshes, materials = [], [], [], []

        def view(data: bytes, target: int) -> int:
            while len(buffers) % 4:
                buffers.append(0)
            views.append({"buffer": 0, "byteOffset": len(buffers), "byteLength": len(data), "target": target})
            buffers.extend(data)
            return len(views) - 1

        def material(colour: str) -> int:
            if colour not in self.colours:
                r, g, b = (int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5))
                materials.append(
                    {
                        "name": colour,
                        "pbrMetallicRoughness": {
                            "baseColorFactor": [round(c**2.2, 4) for c in (r, g, b)] + [1.0],
                            "metallicFactor": 0.4 if colour in ("#c9a64a", "#c0c0c0", "#d8d8d8") else 0.0,
                            "roughnessFactor": 0.6,
                        },
                    }
                )
                self.colours[colour] = len(materials) - 1
            return self.colours[colour]

        for mesh, colour in self.meshes:
            pos = struct.pack(f"<{len(mesh.positions)}f", *mesh.positions)
            nor = struct.pack(f"<{len(mesh.normals)}f", *mesh.normals)
            idx = struct.pack(f"<{len(mesh.indices)}H", *mesh.indices)
            xs, ys, zs = mesh.positions[0::3], mesh.positions[1::3], mesh.positions[2::3]
            count = len(mesh.positions) // 3
            accessors.append({"bufferView": view(pos, 34962), "componentType": 5126, "count": count, "type": "VEC3",
                              "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)]})
            accessors.append({"bufferView": view(nor, 34962), "componentType": 5126, "count": count, "type": "VEC3"})
            accessors.append({"bufferView": view(idx, 34963), "componentType": 5123, "count": len(mesh.indices), "type": "SCALAR"})
            n = len(accessors)
            meshes.append({"primitives": [{"attributes": {"POSITION": n - 3, "NORMAL": n - 2}, "indices": n - 1,
                                           "material": material(colour)}]})
        while len(buffers) % 4:
            buffers.append(0)
        gltf = {
            "asset": {"version": "2.0", "generator": "embedded-ia tools/board3d/glb.py"},
            "extras": {"units": "mm", "width": self.width, "height": self.height},
            "scene": 0,
            "scenes": [{"nodes": list(range(len(self.nodes)))}],
            "nodes": self.nodes,
            "meshes": meshes,
            "materials": materials,
            "accessors": accessors,
            "bufferViews": views,
            "buffers": [{"byteLength": len(buffers)}],
        }
        text = json.dumps(gltf, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        body = struct.pack("<II", len(text), 0x4E4F534A) + text + struct.pack("<II", len(buffers), 0x004E4942) + bytes(buffers)
        return struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body


def read_nodes(data: bytes) -> dict[str, list[float]]:
    """Node name → translation, from a GLB this module wrote (for the tests)."""
    magic, _, _ = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67
    length, kind = struct.unpack_from("<II", data, 12)
    assert kind == 0x4E4F534A
    gltf = json.loads(data[20 : 20 + length])
    return {n["name"]: n.get("translation", [0, 0, 0]) for n in gltf["nodes"]}
