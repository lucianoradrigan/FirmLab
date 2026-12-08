"""Shrink a traced SVG (only M/L/Z paths, like the PhD Radrigan avatar) without touching its structure.

Each closed outline is simplified with Ramer-Douglas-Peucker (tolerance in source pixels) and
written back as compact relative commands; group ids, viewBox, role and aria-label are kept as
they are, so the CSS animations on #body, #mouth, #eyes... still find their groups.

    python3 tools/assets/simplify_svg.py <in.svg> <out.svg> [tolerance]
"""
from __future__ import annotations

import re
import sys

NUM = re.compile(r"[MLZmlz]|-?\d+(?:\.\d+)?")


def subpaths(d: str) -> list[list[tuple[float, float]]]:
    out: list[list[tuple[float, float]]] = []
    tokens = NUM.findall(d)
    i, cmd, cur = 0, "", None
    while i < len(tokens):
        t = tokens[i]
        if t in "MLZmlz":
            cmd = t
            i += 1
            if cmd in "Zz":
                if cur:
                    out.append(cur)
                cur = None
            continue
        x, y = float(tokens[i]), float(tokens[i + 1])
        i += 2
        if cmd == "M":
            if cur:
                out.append(cur)
            cur = [(x, y)]
            cmd = "L"
        else:
            assert cur is not None
            cur.append((x, y))
    if cur:
        out.append(cur)
    return out


def rdp(points: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = points[a], points[b]
        dx, dy = x2 - x1, y2 - y1
        norm = (dx * dx + dy * dy) ** 0.5
        best, at = -1.0, -1
        for k in range(a + 1, b):
            px, py = points[k]
            dist = abs(dy * px - dx * py + x2 * y1 - y2 * x1) / norm if norm else ((px - x1) ** 2 + (py - y1) ** 2) ** 0.5
            if dist > best:
                best, at = dist, k
        if best > eps:
            keep[at] = True
            stack += [(a, at), (at, b)]
    return [p for p, k in zip(points, keep) if k]


def fmt(v: float) -> str:
    return str(int(round(v)))


def encode(rings: list[list[tuple[float, float]]], eps: float) -> str:
    parts: list[str] = []
    for ring in rings:
        # Split the closed ring in two halves so RDP keeps its shape at both ends.
        half = len(ring) // 2
        pts = rdp(ring[: half + 1], eps)[:-1] + rdp(ring[half:] + [ring[0]], eps)[:-1]
        if len(pts) < 3:
            continue
        x0, y0 = round(pts[0][0]), round(pts[0][1])
        seg = [f"M{x0} {y0}"]
        px, py = x0, y0
        rel = []
        for x, y in pts[1:]:
            x, y = round(x), round(y)
            dx, dy = x - px, y - py
            if dx == 0 and dy == 0:
                continue
            if dy == 0:
                rel.append(f"h{dx}")
            elif dx == 0:
                rel.append(f"v{dy}")
            else:
                rel.append(f"l{dx} {dy}" if dx >= 0 or True else "")
            px, py = x, y
        seg.append("".join(rel).replace(" -", "-"))
        parts.append("".join(seg) + "z")
    return "".join(parts)


def main() -> None:
    src, dst = sys.argv[1], sys.argv[2]
    eps = float(sys.argv[3]) if len(sys.argv) > 3 else 0.9
    svg = open(src, encoding="utf-8").read()
    svg = re.sub(r' d="([^"]*)"', lambda m: f' d="{encode(subpaths(m.group(1)), eps)}"', svg)
    svg = re.sub(r">\s+<", "><", svg)
    open(dst, "w", encoding="utf-8").write(svg)


if __name__ == "__main__":
    main()
