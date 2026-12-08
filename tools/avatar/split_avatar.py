"""Split PhD Radrigan's drawing into more animatable groups, without changing how it looks (Etapa 13.10).

The traced SVG paints one path per colour layer, each made of many closed outlines (subpaths). This
script moves outlines between groups by region: the head (with the brows, eyes and mouth inside it)
separates from the torso, so the head can tilt and the brows lift. Nothing is redrawn: every
outline keeps its exact path data, colour and fill rule.

Outlines of one path where one box holds the other are kept together (an even-odd path can punch
a hole with a second outline; splitting them would fill the hole), and a cluster only moves to the
head when it lies wholly inside the head's box. Two layers are one outline around the whole
figure (the dark base and the cyan glow): they stay in the torso, so the head can only move a
pixel or two before the seam would show. Colour layers keep their order inside each group.

    python3 -I tools/avatar/split_avatar.py <in.svg> <out.svg>

The result must render like the input: tools/avatar/compare.mjs checks it pixel by pixel.
Regions are in the drawing's own units (viewBox 0 0 1312 1199), read off a render of it.
"""
from __future__ import annotations

import re
import sys

# x0, y0, x1, y1. The head: hair, face, glasses and beard, above the collar.
HEAD = (430, 0, 1100, 735)
# The two eyebrows, between the hair line and the top of the glasses (left and right as drawn).
BROWS = {"brow-left": (585, 280, 710, 334), "brow-right": (745, 280, 890, 334)}
PARTS = ("torso", "head", *BROWS)

GROUP = re.compile(r'<g id="([^"]+)"([^>]*)>(.*?)</g>', re.S)
PATH = re.compile(r"<path ([^>]*?)d=\"([^\"]+)\"([^>]*)/>")
SUB = re.compile(r"M[^M]*")
CMD = re.compile(r"([MhlvzHLV])([^MhlvzHLV]*)")
INT = re.compile(r"-?\d+")

Box = tuple[int, int, int, int]


def box_of(sub: str) -> Box:
    """The exact box of one outline: the paths are straight lines only (M, l, h, v, z)."""
    x = y = 0
    xs: list[int] = []
    ys: list[int] = []
    for cmd, args in CMD.findall(sub):
        n = [int(v) for v in INT.findall(args)]
        if cmd == "M":
            x, y = n[0], n[1]
            xs.append(x)
            ys.append(y)
            n, cmd = n[2:], "l"
        if cmd == "l":
            for i in range(0, len(n), 2):
                x, y = x + n[i], y + n[i + 1]
                xs.append(x)
                ys.append(y)
        elif cmd == "h":
            for v in n:
                x += v
                xs.append(x)
                ys.append(y)
        elif cmd == "v":
            for v in n:
                y += v
                xs.append(x)
                ys.append(y)
        elif cmd not in "zZ":
            raise ValueError(f"unexpected path command {cmd!r}")
    return min(xs), min(ys), max(xs), max(ys)


def inside(b: Box, region: Box) -> bool:
    return b[0] >= region[0] and b[1] >= region[1] and b[2] <= region[2] and b[3] <= region[3]


def contains(a: Box, b: Box) -> bool:
    return a[0] <= b[0] and a[1] <= b[1] and a[2] >= b[2] and a[3] >= b[3]


def clusters(subs: list[str]) -> list[list[int]]:
    """Indexes of outlines that may share a fill, transitively: one box holds the other (where an
    even-odd hole would be). Outlines that only touch stay apart; compare.mjs proves the render."""
    boxes = [box_of(s) for s in subs]
    parent = list(range(len(subs)))

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    order = sorted(range(len(subs)), key=lambda i: boxes[i][0])
    active: list[int] = []
    for i in order:
        active = [j for j in active if boxes[j][2] >= boxes[i][0]]
        for j in active:
            if contains(boxes[i], boxes[j]) or contains(boxes[j], boxes[i]):
                parent[root(i)] = root(j)
        active.append(i)
    groups: dict[int, list[int]] = {}
    for i in range(len(subs)):
        groups.setdefault(root(i), []).append(i)
    return list(groups.values())


def region_of(cluster_box: Box) -> str:
    for name, b in BROWS.items():
        if inside(cluster_box, b):
            return name
    if inside(cluster_box, HEAD):
        return "head"
    return "torso"


def split_body(body: str) -> dict[str, list[str]]:
    """The body group's paths, each cut into its head, brows and torso parts (same attributes)."""
    out: dict[str, list[str]] = {name: [] for name in PARTS}
    for before, d, after in PATH.findall(body):
        subs = SUB.findall(d)
        boxes = [box_of(s) for s in subs]
        parts: dict[str, list[int]] = {name: [] for name in PARTS}
        for c in clusters(subs):
            b = (
                min(boxes[i][0] for i in c),
                min(boxes[i][1] for i in c),
                max(boxes[i][2] for i in c),
                max(boxes[i][3] for i in c),
            )
            parts[region_of(b)].extend(c)
        for name, idx in parts.items():
            if idx:
                # Original outline order inside the path: it does not change the even-odd fill,
                # but keeps the output stable and easy to diff.
                text = "".join(subs[i] for i in sorted(idx))
                out[name].append(f"<path {before}d=\"{text}\"{after}/>")
    return out


def main(src: str, dst: str) -> None:
    svg = open(src, encoding="utf-8").read()
    groups = {m.group(1): m.group(3) for m in GROUP.finditer(svg)}
    expected = ["body", "mouth", "eyes", "eye-right", "arm-left", "arm-right"]
    if list(groups) != expected:
        raise SystemExit(f"unexpected groups {list(groups)}: this script expects {expected}")
    head_start = svg.index("<g id=")
    open_tag = svg[:head_start]
    body = split_body(groups["body"])
    # Head features sit inside #head so a tilt moves them together; #body still wraps it all.
    new = (
        open_tag
        + '<g id="body">'
        + '<g id="torso">' + "".join(body["torso"]) + "</g>"
        + '<g id="head">'
        + "".join(body["head"])
        + '<g id="brows">'
        + '<g id="brow-left">' + "".join(body["brow-left"]) + "</g>"
        + '<g id="brow-right">' + "".join(body["brow-right"]) + "</g>"
        + "</g>"
        + '<g id="mouth">' + groups["mouth"] + "</g>"
        + '<g id="eyes">' + groups["eyes"] + "</g>"
        + '<g id="eye-right">' + groups["eye-right"] + "</g>"
        + "</g></g>"
        + '<g id="arm-left">' + groups["arm-left"] + "</g>"
        + '<g id="arm-right">' + groups["arm-right"] + "</g>"
        + "</svg>\n"
    )
    open(dst, "w", encoding="utf-8").write(new)
    counts = {k: sum(len(SUB.findall(PATH.search(p).group(2))) for p in v) for k, v in body.items()}  # type: ignore[union-attr]
    print(f"{src}: {len(svg)} bytes -> {dst}: {len(new)} bytes; outlines {counts}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
