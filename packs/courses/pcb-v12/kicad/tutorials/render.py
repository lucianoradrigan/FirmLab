#!/usr/bin/env python3
"""Renders a tutorial's scenes to still frames and captions (make tutorial-videos, KiCad 10 worker).

    python3 render.py <tutorial> <work dir>

Reads <tutorial>/video.json and the project states in <tutorial>/steps/, and writes to the work
dir: one 1280×720 PNG per scene, scenes.json (durations), captions in English and Spanish
(WebVTT) and a poster. Every picture is KiCad's own output: kicad-cli exports the schematic and
board as PDF (rasterised with Ghostscript), renders the board in 3D, and writes the ERC, DRC,
Gerber and drill files the report cards list. Nothing is drawn by hand except the frame around
them and the highlight of what changed since the previous scene of the same view.

Deterministic: the same states give the same frames (no dates, fixed fonts and sizes).
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
W, H = 1280, 720
HEAD, FOOT = 56, 96  # the header band, and the band kept clear for the captions the browser draws
BG = (16, 22, 20)
INK = (232, 238, 235)
MUTED = (150, 166, 160)
COPPER = (222, 140, 82)
OK = (64, 180, 120)
ERROR = (230, 96, 86)
WARN = (232, 180, 80)
FONTS = Path("/usr/share/fonts/truetype/dejavu")
CROSSFADE = 0.6


def font(size: int, mono: bool = False, bold: bool = False) -> ImageFont.FreeTypeFont:
    name = "DejaVuSansMono" if mono else "DejaVuSans"
    return ImageFont.truetype(str(FONTS / f"{name}{'-Bold' if bold else ''}.ttf"), size)


def run(*args: str) -> None:
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def rasterise(pdf: Path, png: Path) -> None:
    run("gs", "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-sDEVICE=png16m", f"-r{DPI}", "-dTextAlphaBits=4",
        "-dGraphicsAlphaBits=4", "-dFirstPage=1", "-dLastPage=1", f"-sOutputFile={png}", str(pdf))


PCB_LAYERS = {
    # Front copper only: a PDF plot paints the layers in order, and the back pour would hide it.
    "copper": (["F.Cu", "F.Silkscreen", "Edge.Cuts"], False),
    "top": (["F.Cu", "F.Mask", "F.Silkscreen", "Edge.Cuts"], False),
    "bottom": (["B.Cu", "B.Mask", "B.Silkscreen", "Edge.Cuts"], True),
}


def stable(violations: list[dict]) -> list[dict]:
    """KiCad's checkers run in parallel and list violations in any order: sort them (and their
    items), so the same board always gives the same card."""
    def item_key(i: dict) -> tuple:
        pos = i.get("pos", {})
        return (i.get("description", ""), pos.get("x", 0), pos.get("y", 0))

    out = [{**v, "items": sorted(v.get("items", []), key=item_key)} for v in violations]
    return sorted(out, key=lambda v: (v.get("severity", ""), v.get("type", ""), v.get("description", ""),
                                      [item_key(i) for i in v["items"]]))


def export(state_dir: Path, state: str, view: str, raw: Path) -> Path | dict:
    """KiCad's output for one state and view: a PNG path, or a report (dict) for the cards."""
    sch, pcb = state_dir / f"{state}.kicad_sch", state_dir / f"{state}.kicad_pcb"
    out = raw / f"{state}__{view}"
    if view == "sch":
        run("kicad-cli", "sch", "export", "pdf", "-e", "--exclude-pdf-metadata", "-o", f"{out}.pdf", str(sch))
        rasterise(Path(f"{out}.pdf"), Path(f"{out}.png"))
        return Path(f"{out}.png")
    if view in PCB_LAYERS:
        layers, mirror = PCB_LAYERS[view]
        args = ["kicad-cli", "pcb", "export", "pdf", "--mode-single", "--subtract-soldermask", "--check-zones",
                "-l", ",".join(layers), "-o", f"{out}.pdf", str(pcb)]
        run(*args, *(["--mirror"] if mirror else []))
        rasterise(Path(f"{out}.pdf"), Path(f"{out}.png"))
        return Path(f"{out}.png")
    if view == "3d":
        # Rendered with the state (states.py): the ray tracer's output varies slightly between runs.
        return state_dir / "render-3d.png"
    if view == "erc":
        run("kicad-cli", "sch", "erc", "--format", "json", "--severity-all", "-o", f"{out}.json", str(sch))
        data = json.loads(Path(f"{out}.json").read_text())
        items = [v for s in data["sheets"] for v in s["violations"]]
        return {"kind": "ERC", "subject": sch.name, "violations": stable(items)}
    if view == "drc":
        parity = ["--schematic-parity"] if sch.exists() else []
        run("kicad-cli", "pcb", "drc", "--format", "json", "--severity-all", "--refill-zones", *parity,
            "-o", f"{out}.json", str(pcb))
        data = json.loads(Path(f"{out}.json").read_text())
        items = data["violations"] + data.get("unconnected_items", []) + data.get("schematic_parity", [])
        return {"kind": "DRC", "subject": pcb.name, "violations": stable(items)}
    if view == "files":
        release = raw / f"{state}__release"
        shutil.rmtree(release, ignore_errors=True)
        release.mkdir()
        run("kicad-cli", "pcb", "export", "gerbers", "--check-zones", "-l",
            "F.Cu,B.Cu,F.Mask,B.Mask,F.Silkscreen,B.Silkscreen,F.Paste,Edge.Cuts", "-o", f"{release}/", str(pcb))
        run("kicad-cli", "pcb", "export", "drill", "--format", "excellon", "-u", "mm", "--excellon-separate-th",
            "-o", f"{release}/", str(pcb))
        files = sorted((f.name, f.stat().st_size) for f in release.iterdir() if f.is_file())
        return {"kind": "FILES", "subject": "release/", "files": files}
    raise SystemExit(f"unknown view {view!r}")


def trim_box(images: list[Image.Image]) -> tuple[int, int, int, int]:
    """The union of the drawn area of several renders of one view (white is paper)."""
    box = None
    for im in images:
        diff = ImageChops.difference(im.convert("RGB"), Image.new("RGB", im.size, (255, 255, 255)))
        b = diff.point(lambda v: 255 if v > 12 else 0).getbbox()
        if b:
            box = b if box is None else (min(box[0], b[0]), min(box[1], b[1]), max(box[2], b[2]), max(box[3], b[3]))
    if box is None:
        return (0, 0, *images[0].size)
    pad = 40
    w, h = images[0].size
    return (max(0, box[0] - pad), max(0, box[1] - pad), min(w, box[2] + pad), min(h, box[3] + pad))


def changed_boxes(a: Image.Image, b: Image.Image, cell: int = 24) -> list[tuple[int, int, int, int]]:
    """Regions that differ between two renders, as boxes: a coarse grid of changed cells, merged."""
    diff = ImageChops.difference(a.convert("L"), b.convert("L")).point(lambda v: 255 if v > 16 else 0)
    w, h = diff.size
    cols, rows = (w + cell - 1) // cell, (h + cell - 1) // cell
    small = diff.resize((cols, rows), Image.Resampling.BOX).load()
    on = {(x, y) for y in range(rows) for x in range(cols) if small[x, y] > 2}
    boxes = []
    while on:
        stack = [on.pop()]
        x0 = x1 = stack[0][0]
        y0 = y1 = stack[0][1]
        while stack:
            x, y = stack.pop()
            x0, x1, y0, y1 = min(x0, x), max(x1, x), min(y0, y), max(y1, y)
            for dx in (-2, -1, 0, 1, 2):
                for dy in (-2, -1, 0, 1, 2):
                    n = (x + dx, y + dy)
                    if n in on:
                        on.remove(n)
                        stack.append(n)
        boxes.append((x0 * cell, y0 * cell, (x1 + 1) * cell, (y1 + 1) * cell))
    return sorted(boxes)


def frame(label: str, n: int, total: int) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    d.text((40, 18), f"{label} · KiCad 10", font=font(20, mono=True, bold=True), fill=COPPER)
    counter = f"{n} / {total}"
    d.text((W - 40 - d.textlength(counter, font=font(20, mono=True)), 18), counter, font=font(20, mono=True), fill=MUTED)
    d.rectangle((40, HEAD - 6, W - 40, HEAD - 5), fill=(44, 56, 52))
    # The step dots: where this scene sits in the video.
    for i in range(total):
        x = W // 2 - (total - 1) * 11 + i * 22
        d.ellipse((x - 5, 22, x + 5, 32), fill=COPPER if i < n else (60, 74, 70))
    return im, d


def place_picture(im: Image.Image, picture: Image.Image, boxes: list[tuple[int, int, int, int]]) -> None:
    """The render, fitted; each change outlined. A change too small to see gets a magnified inset."""
    small = boxes and max((b[2] - b[0]) * (b[3] - b[1]) for b in boxes) < 0.01 * picture.width * picture.height
    area = (40, HEAD + 10, W - 40 - (440 if small else 0), H - FOOT)
    aw, ah = area[2] - area[0], area[3] - area[1]
    scale = min(aw / picture.width, ah / picture.height)
    size = (max(1, round(picture.width * scale)), max(1, round(picture.height * scale)))
    fitted = picture.convert("RGB").resize(size, Image.Resampling.LANCZOS)
    x, y = area[0] + (aw - size[0]) // 2, area[1] + (ah - size[1]) // 2
    im.paste(fitted, (x, y))
    d = ImageDraw.Draw(im)
    for b in boxes:
        r = (x + b[0] * scale - 6, y + b[1] * scale - 6, x + b[2] * scale + 6, y + b[3] * scale + 6)
        d.rounded_rectangle(r, radius=8, outline=COPPER, width=4)
    if small:
        b = max(boxes, key=lambda b: (b[2] - b[0]) * (b[3] - b[1]))
        cx, cy = (b[0] + b[2]) / 2, (b[1] + b[3]) / 2
        half = max(60, (b[2] - b[0]), (b[3] - b[1]))
        crop = picture.crop((round(cx - half), round(cy - half), round(cx + half), round(cy + half)))
        side = 400
        inset = crop.convert("RGB").resize((side, side), Image.Resampling.LANCZOS)
        ix, iy = W - 40 - side, HEAD + 10 + (ah - side) // 2
        im.paste(inset, (ix, iy))
        d.rounded_rectangle((ix - 3, iy - 3, ix + side + 3, iy + side + 3), radius=6, outline=COPPER, width=4)
        d.line((x + b[2] * scale + 6, y + cy * scale, ix - 3, iy + side // 2), fill=COPPER, width=3)


def card(im: Image.Image, report: dict) -> None:
    d = ImageDraw.Draw(im)
    x, y = 80, HEAD + 40
    title = font(34, bold=True)
    body = font(20)
    mono = font(18, mono=True)
    if report["kind"] == "FILES":
        d.text((x, y), f"{report['subject']}  ·  {len(report['files'])} files", font=title, fill=INK)
        y += 64
        half = (len(report["files"]) + 1) // 2
        for i, (name, size) in enumerate(report["files"]):
            cx = x + (0 if i < half else 560)
            cy = y + (i if i < half else i - half) * 34
            d.text((cx, cy), name, font=mono, fill=INK)
            d.text((cx + 470 - d.textlength(f"{size:,} B", font=mono), cy), f"{size:,} B", font=mono, fill=MUTED)
        return
    items = report["violations"]
    errors = [v for v in items if v.get("severity") == "error"]
    warnings = [v for v in items if v.get("severity") == "warning"]
    d.text((x, y), f"{report['kind']}  ·  {report['subject']}", font=title, fill=INK)
    y += 70
    summary = [(f"{len(errors)} error" + ("" if len(errors) == 1 else "s"), ERROR if errors else OK),
               (f"{len(warnings)} warning" + ("" if len(warnings) == 1 else "s"), WARN if warnings else OK)]
    cx = x
    for text, colour in summary:
        w = d.textlength(text, font=font(24, bold=True)) + 32
        d.rounded_rectangle((cx, y, cx + w, y + 44), radius=22, outline=colour, width=3)
        d.text((cx + 16, y + 8), text, font=font(24, bold=True), fill=colour)
        cx += w + 16
    y += 76
    if not items:
        d.text((x, y), "No violations.", font=body, fill=OK)
    for v in items[:5]:
        colour = ERROR if v.get("severity") == "error" else WARN
        d.text((x, y), f"[{v.get('type', '')}]", font=mono, fill=colour)
        y += 28
        d.text((x + 20, y), str(v.get("description", ""))[:96], font=body, fill=INK)
        y += 30
        for item in v.get("items", [])[:2]:
            d.text((x + 20, y), str(item.get("description", ""))[:100], font=mono, fill=MUTED)
            y += 26
        y += 8


DPI = 200


def edge_box(pcb: Path) -> tuple[float, float, float, float]:
    """The board outline (Edge.Cuts) in mm, from KiCad's own board model."""
    import pcbnew

    box = pcbnew.LoadBoard(str(pcb)).GetBoardEdgesBoundingBox()
    mm = pcbnew.ToMM
    return (mm(box.GetX()), mm(box.GetY()), mm(box.GetRight()), mm(box.GetBottom()))


def drawn_box(picture: Image.Image) -> tuple[int, int, int, int] | None:
    diff = ImageChops.difference(picture.convert("RGB"), Image.new("RGB", picture.size, (255, 255, 255)))
    return diff.point(lambda v: 255 if v > 12 else 0).getbbox()


def drc_marks(report, view: str, picture: Image.Image, edges) -> list[tuple[int, int, int, int]]:
    """Where DRC found an error, on an unmirrored board render. The outline's box in mm and the
    drawn area's box in pixels give the mapping. Of each error's items, the shortest track marks
    the spot (a long track's position is only where it starts)."""
    if not isinstance(report, dict) or view not in ("copper", "top") or edges is None:
        return []
    drawn = drawn_box(picture)
    if drawn is None:
        return []
    sx = (drawn[2] - drawn[0]) / (edges[2] - edges[0])
    sy = (drawn[3] - drawn[1]) / (edges[3] - edges[1])
    marks = []
    for v in report["violations"]:
        items = [i for i in v.get("items", []) if "pos" in i]
        if v.get("severity") != "error" or not items:
            continue

        def length(item: dict) -> float:
            m = re.search(r"length ([0-9.]+) mm", item.get("description", ""))
            return float(m.group(1)) if m else 0.0

        item = min(items, key=length)
        x = drawn[0] + (item["pos"]["x"] - edges[0]) * sx
        y = drawn[1] + (item["pos"]["y"] - edges[1]) * sy
        r = 1.0 * sx
        marks.append((round(x - r), round(y - r), round(x + r), round(y + r)))
    return marks


def encode_script(name: str, durations: list[float], fps: int = 25, crf: tuple[int, int] = (23, 36)) -> str:
    """The ffmpeg commands that join the frames (run in the ffmpeg image, in the work dir): each
    scene a still, crossfades between them, H.264 MP4 and VP9 WebM. One thread and bit-exact
    flags, so the same frames always give the same bytes."""
    inputs = " ".join(f"-loop 1 -framerate {fps} -t {d + CROSSFADE:.2f} -i scene-{i:02d}.png" for i, d in enumerate(durations))
    chain, label, offset = [], "[s0]", 0.0
    parts = [f"[{i}:v]format=yuv420p,setsar=1[s{i}]" for i in range(len(durations))]
    for i in range(1, len(durations)):
        offset += durations[i - 1] - CROSSFADE
        out = f"[x{i}]"
        chain.append(f"{label}[s{i}]xfade=transition=fade:duration={CROSSFADE}:offset={offset:.2f}{out}")
        label = out
    graph = ";".join(parts + chain)
    total = sum(durations) - CROSSFADE * (len(durations) - 1)
    common = f'-filter_complex "{graph}" -map "{label}" -t {total:.2f} -r {fps} -map_metadata -1 -fflags +bitexact -flags:v +bitexact'
    return "\n".join([
        "#!/bin/sh",
        "# Written by render.py: joins the scene frames into the tutorial's video.",
        "set -eu",
        f"ffmpeg -hide_banner -loglevel error -y {inputs} {common} -c:v libx264 -preset medium -crf {crf[0]} -threads 1 "
        f"-pix_fmt yuv420p -movflags +faststart {name}.mp4",
        f"ffmpeg -hide_banner -loglevel error -y {inputs} {common} -c:v libvpx-vp9 -b:v 0 -crf {crf[1]} -deadline good "
        f"-cpu-used 2 -row-mt 0 -threads 1 {name}.webm",
        "",
    ])


def timestamp(t: float) -> str:
    ms = round(t * 1000)
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d}.{ms % 1000:03d}"


def main(tutorial: str, work: Path) -> None:
    spec = json.loads((HERE / tutorial / "video.json").read_text())
    scenes = spec["scenes"]
    raw = work / "raw"
    shutil.rmtree(work, ignore_errors=True)
    raw.mkdir(parents=True)
    os.environ.setdefault("HOME", "/tmp")

    # KiCad writes its local settings (.kicad_prl) next to a project it opens: work on a copy, so
    # the committed states stay untouched.
    states = work / "states"
    shutil.copytree(HERE / tutorial / "steps", states, ignore=shutil.ignore_patterns("*.kicad_prl"))

    outputs: dict[tuple[str, str], Path | dict] = {}
    for s in scenes:
        key = (s["state"], s["view"])
        if key not in outputs:
            outputs[key] = export(states / s["state"], s["state"], s["view"], raw)

    # One crop per view across the states, so consecutive scenes line up and their diff is real.
    pictures: dict[tuple[str, str], Image.Image] = {}
    crops: dict[str, tuple[int, int, int, int]] = {}
    for view in {v for _, v in outputs}:
        keys = [k for k in outputs if k[1] == view and isinstance(outputs[k], Path)]
        if not keys:
            continue
        images = [Image.open(outputs[k]).convert("RGB") for k in keys]
        box = trim_box(images) if view != "3d" else (0, 0, *images[0].size)
        crops[view] = box
        for k, im in zip(keys, images):
            pictures[k] = im.crop(box)

    total = len(scenes)
    durations = []
    last_of_view: dict[str, Image.Image] = {}
    for i, s in enumerate(scenes):
        im, _ = frame(spec["label"], i + 1, total)
        key = (s["state"], s["view"])
        out = outputs[key]
        if isinstance(out, Path):
            picture = pictures[key]
            before = last_of_view.get(s["view"])
            boxes = changed_boxes(before, picture) if before is not None and before.size == picture.size else []
            pcb = states / s["state"] / f"{s['state']}.kicad_pcb"
            edges = edge_box(pcb) if s["view"] in ("copper", "top") and pcb.exists() else None
            marks = drc_marks(outputs.get((s["state"], "drc")), s["view"], picture, edges)
            boxes = marks or boxes
            place_picture(im, picture, boxes)
            last_of_view[s["view"]] = picture
        else:
            card(im, out)
        im.save(work / f"scene-{i:02d}.png", optimize=False)
        durations.append(float(s["seconds"]))

    # Captions: each scene's text from the moment it is fully in (crossfades overlap).
    starts = [0.0]
    for d in durations[:-1]:
        starts.append(starts[-1] + d - CROSSFADE)
    end = starts[-1] + durations[-1]
    for lang in ("en", "es"):
        cues = ["WEBVTT", ""]
        for i, s in enumerate(scenes):
            stop = starts[i + 1] if i + 1 < total else end
            cues += [str(i + 1), f"{timestamp(starts[i])} --> {timestamp(stop)}", s[lang], ""]
        (work / f"captions.{lang}.vtt").write_text("\n".join(cues))
    Image.open(work / "scene-00.png").convert("RGB").save(work / "poster.jpg", quality=82, optimize=True)
    (work / "scenes.json").write_text(json.dumps({"durations": durations, "crossfade": CROSSFADE, "seconds": end}))
    (work / "encode.sh").write_text(encode_script(tutorial, durations))
    print(f"{tutorial}: {total} scenes, {end:.1f} s")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
