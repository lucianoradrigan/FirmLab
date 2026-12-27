#!/usr/bin/env python3
"""A visual tutorial's film: its own steps, one after another (make tutorial-videos, KiCad 10 worker).

    python3 film.py <tutorial> <work dir>

Reads <tutorial>/steps.json and the pictures views.py left in <tutorial>/views/, so a film can only
show what the steps show. Each step is its instruction as the caption, its picture before the change
when it has one, and the result with its marks. It leaves the same files render.py does (frames,
captions in both languages, poster, scenes.json and encode.sh), and lasts 60 to 90 s: each picture
stays in proportion to the words read over it.
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw

from render import BG, CROSSFADE, FOOT, H, HEAD, INK, MUTED, W, encode_script, font, frame, timestamp

HERE = Path(__file__).resolve().parent
PINK, LIGHT = (224, 80, 143), (255, 255, 255)  # --part-pink and --part-light, as on the page
SHORTEST, LONGEST = 60.0, 90.0
BEFORE = 2.4
WORDS_PER_SECOND = 2.9


def picture(views: Path, image: dict, work: Path) -> Image.Image:
    source = views / image["wide"]["src"]
    if source.suffix != ".svg":
        return Image.open(source).convert("RGB")
    png = work / f"{source.stem}.png"
    subprocess.run(["gdk-pixbuf-thumbnailer", "-s", "1200", str(source), str(png)], check=True, capture_output=True)
    drawn = Image.open(png).convert("RGBA")
    paper = Image.new("RGB", drawn.size, LIGHT)
    paper.paste(drawn, mask=drawn.getchannel("A"))
    return paper


def scene(label: str, n: int, total: int, im: Image.Image, marks: list, note: str) -> Image.Image:
    """One frame: the step's picture, fitted, with its numbered marks and a word above it."""
    page, d = frame(label, n, total)
    left, top, right, bottom = 40, HEAD + 34, W - 40, H - FOOT
    scale = min((right - left) / im.width, (bottom - top) / im.height, 1.6)
    size = (round(im.width * scale), round(im.height * scale))
    x, y = left + (right - left - size[0]) // 2, top + (bottom - top - size[1]) // 2
    page.paste(im.resize(size, Image.Resampling.LANCZOS), (x, y))
    d.text((40, HEAD + 4), note, font=font(17, bold=True), fill=INK if marks else MUTED)
    number = font(17, bold=True)
    for i, (mx, my, mw, mh) in enumerate(marks):
        box = (x + mx * size[0], y + my * size[1], x + (mx + mw) * size[0], y + (my + mh) * size[1])
        d.rounded_rectangle((box[0] - 5, box[1] - 5, box[2] + 5, box[3] + 5), 6, outline=LIGHT, width=2)
        d.rounded_rectangle((box[0] - 3, box[1] - 3, box[2] + 3, box[3] + 3), 5, outline=PINK, width=3)
        if len(marks) > 1:
            cy = (box[1] + box[3]) / 2
            cx = box[0] - 20 if box[0] - 34 > 4 else min(box[2] + 20, W - 16)
            d.ellipse((cx - 14, cy - 14, cx + 14, cy + 14), fill=BG, outline=LIGHT, width=2)
            t = str(i + 1)
            d.text((cx - d.textlength(t, font=number) / 2, cy - 11), t, font=number, fill=LIGHT)
    return page


def sentences(text: str) -> list[str]:
    """The instruction in pieces of two caption lines at most."""
    out: list[str] = []
    for s in re.split(r"(?<=[.:;?!])\s+", text):
        if out and len(out[-1]) + len(s) < 84:
            out[-1] += f" {s}"
        else:
            out.append(s)
    return out


def main(tutorial: str, work: Path) -> None:
    spec = json.loads((HERE / tutorial / "steps.json").read_text())
    views = HERE / tutorial / "views"
    index = json.loads((views / "index.json").read_text())["steps"]
    work.mkdir(parents=True, exist_ok=True)

    shots: list[tuple[Image.Image, list, str]] = []
    steps: list[tuple[list[int], list[float], dict]] = []  # its scenes, their weight, its text
    for n, (key, step) in enumerate(spec["steps"].items(), 1):
        mine, weights = [], []
        words = max(len(step["do"][lang].split()) for lang in ("en", "es"))
        parts = [index[key][p] for p in ("picture", "also") if p in index[key]]
        for part in parts:
            if "before" in part:
                mine.append(len(shots))
                weights.append(0.0)
                shots.append((picture(views, part["before"], work), [], f"{n} · Before / Antes"))
            mine.append(len(shots))
            weights.append(max(3.0, words / WORDS_PER_SECOND / len(parts)))
            shots.append((picture(views, part["after"], work), part["marks"], f"{n} · After / Después" if "before" in part else str(n)))
        steps.append((mine, weights, step["do"]))

    fixed = sum(BEFORE for _, weights, _ in steps for w in weights if not w)
    read = sum(w for _, weights, _ in steps for w in weights)
    overlap = CROSSFADE * (len(shots) - 1)
    wanted = min(LONGEST - 1, max(SHORTEST + 2, fixed + read - overlap))
    stretch = (wanted + overlap - fixed) / read
    if not 0.55 <= stretch <= 2.5:
        sys.exit(f"{tutorial}: {len(shots)} pictures and {read:.0f} s of reading do not fit in {SHORTEST:.0f} to {LONGEST:.0f} s")

    durations = [0.0] * len(shots)
    for mine, weights, _ in steps:
        for i, w in zip(mine, weights):
            durations[i] = round(w * stretch, 2) if w else BEFORE
    for i, (im, marks, note) in enumerate(shots):
        scene(index_label(spec), i + 1, len(shots), im, marks, note).save(work / f"scene-{i:02d}.png")
    starts = [0.0]
    for d in durations:
        starts.append(starts[-1] + d - CROSSFADE)
    end = starts[-1] + CROSSFADE

    for lang in ("en", "es"):
        cues = ["WEBVTT", ""]
        for k, (mine, _, text) in enumerate(steps):
            a = starts[mine[0]]
            b = starts[mine[-1] + 1] if k + 1 < len(steps) else end
            pieces = sentences(text[lang])
            letters = sum(map(len, pieces))
            for piece in pieces:
                stop = a + (b - starts[mine[0]]) * len(piece) / letters
                cues += [f"{timestamp(a)} --> {timestamp(stop)}", piece, ""]
                a = stop
        (work / f"captions.{lang}.vtt").write_text("\n".join(cues))
    # The poster is the last result: what the reader will have made.
    Image.open(work / f"scene-{len(shots) - 1:02d}.png").convert("RGB").save(work / "poster.jpg", quality=82, optimize=True)
    (work / "scenes.json").write_text(json.dumps({"durations": durations, "crossfade": CROSSFADE, "seconds": end}))
    (work / "encode.sh").write_text(encode_script(tutorial, durations, fps=10, crf=(27, 42)))
    print(f"{tutorial}: {len(shots)} scenes, {end:.0f} s")


def index_label(spec: dict) -> str:
    return spec["label"].removesuffix(" · KiCad 10")


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]))
