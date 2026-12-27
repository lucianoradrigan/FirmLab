"""Pictures, ZIPs and index.json of a visual tutorial (build.py views)."""
from __future__ import annotations

import hashlib
import json
import math
import shutil
import subprocess
from pathlib import Path

import stepkit
from PIL import Image

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[4] / ".cache"
WIDE = 1240  # px: the widest picture (the page's column is 820 px, twice on a sharp screen at most)
PHONE = 720
SHARP = 640  # px: no picture narrower than this
LIMIT = 150 * 1024
DPI = 300
LAYERS = {"front": "F.Cu,F.Mask,F.Silkscreen,Edge.Cuts", "back": "B.Cu,B.Mask,B.Silkscreen,Edge.Cuts",
          "in1": "In1.Cu,Edge.Cuts", "in2": "In2.Cu,Edge.Cuts", "f-in1": "In1.Cu,F.Cu,Edge.Cuts", "notes": "F.Fab,F.Courtyard,User.Drawings,User.Comments,Edge.Cuts"}
MM = DPI / 25.4
WRITTEN: dict = {}


#: Boards go on the dark of KiCad's own editor: the silkscreen's yellow cannot be read on white.
BOARD_BACK = (0, 16, 35)


def raster(pdf: Path, back: tuple[int, int, int] = (255, 255, 255), dpi: int = DPI) -> Image.Image:
    png = pdf.with_suffix(".png")
    subprocess.run(["gs", "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-sDEVICE=pngalpha", f"-r{dpi}", "-dTextAlphaBits=4",
                    "-dGraphicsAlphaBits=4", "-dFirstPage=1", "-dLastPage=1", f"-sOutputFile={png}", str(pdf)], check=True)
    im = Image.open(png).convert("RGBA")
    out = Image.new("RGB", im.size, back)
    out.paste(im, mask=im.getchannel("A"))
    return out


def dots(spec: dict) -> int:
    """Dots per inch: a detail of a few millimetres is drawn larger, not left the size of a stamp."""
    width = spec["crop"][2] * MM if "crop" in spec else WIDE
    return DPI * min(4, math.ceil(SHARP / width))


class Source:
    """A picture before it is cropped, and how its marks are measured (scale and origin)."""

    def __init__(self, image: Image.Image, scale: float = 1.0, origin: tuple[float, float] = (0.0, 0.0), svg: Path | None = None) -> None:
        self.image, self.scale, self.origin, self.svg = image, scale, origin, svg

    def px(self, box: list[float]) -> tuple[float, float, float, float]:
        x, y = (box[0] - self.origin[0]) * self.scale, (box[1] - self.origin[1]) * self.scale
        return (x, y, x + box[2] * self.scale, y + box[3] * self.scale)

    def crop(self, box: list[float]) -> "Source":
        x0, y0, x1, y1 = (round(v) for v in self.px(box))
        x0, y0, x1, y1 = max(0, x0), max(0, y0), min(self.image.width, x1), min(self.image.height, y1)
        return Source(self.image.crop((x0, y0, x1, y1)), self.scale, (self.origin[0] + x0 / self.scale, self.origin[1] + y0 / self.scale))


def picture(tutorial: str, spec: dict, work: Path, cache: dict) -> Source:
    key = json.dumps(spec, sort_keys=True)
    if key in cache:
        return cache[key]
    if "shot" in spec:
        out = Source(Image.open(CACHE / "tutorial-shots" / tutorial / f"{spec['shot']}.png").convert("RGB"))
    elif "drawing" in spec:
        svg = HERE / tutorial / "drawings" / f"{spec['drawing']}.svg"
        # A drawing of our own goes as SVG, sharp at any size: it only needs its proportions here.
        x, y, w, h = (float(v) for v in svg.read_text().split('viewBox="', 1)[1].split('"', 1)[0].split())
        out = Source(Image.new("L", (round(w), round(h))), 1.0, (x, y), svg)
    else:
        name, view = spec["state"], spec["view"]
        folder = CACHE / "tutorial-states" / tutorial / name
        pdf = work / f"{name}-{view}.pdf"
        if view == "3d":
            png = pdf.with_suffix(".png")
            stepkit.cli("pcb", "render", "--quality", "basic", "--background", "opaque", "-w", "1600", "-h", "1000", "--rotate", "-38,0,24",
                        "--zoom", "0.9", "-o", str(png), str(folder / f"{name}.kicad_pcb"))
            out = Source(Image.open(png).convert("RGB"))
        elif view == "schematic":
            sheet = spec.get("sheet", f"{name}.kicad_sch")
            stepkit.cli("sch", "export", "pdf", "-e", "-o", str(pdf), str(folder / sheet))
            out = Source(raster(pdf, dpi=dots(spec)), dots(spec) / 25.4)
        else:
            stepkit.cli("pcb", "export", "pdf", "--mode-single", "--subtract-soldermask", "-l", LAYERS[view], "-o", str(pdf),
                        str(folder / f"{name}.kicad_pcb"))
            out = Source(raster(pdf, BOARD_BACK, dots(spec)), dots(spec) / 25.4)
        for extra in folder.glob("*.kicad_prl"):
            extra.unlink()
        if "crop" in spec:
            out = out.crop(spec["crop"])
    cache[key] = out
    return out


def save(source: Source, views: Path, stem: str, width: int) -> dict:
    """WebP, at most `width` wide and 150 KB. The same picture is written once and shared."""
    im = source.image
    if source.svg:
        target = views / f"{stem}.svg"
        shutil.copyfile(source.svg, target)
        return {"src": target.name, "w": im.width, "h": im.height, "bytes": target.stat().st_size}
    digest = (im.size, width, hashlib.sha256(im.tobytes()).hexdigest())
    if digest in WRITTEN:
        return WRITTEN[digest]
    target = views / f"{stem}.webp"
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.Resampling.LANCZOS)
    for quality in (90, 82, 74, 66, 58, 50):
        im.save(target, "WEBP", quality=quality, method=6)
        if target.stat().st_size <= LIMIT:
            break
    else:
        raise SystemExit(f"{target.name}: more than {LIMIT} bytes even at quality 50")
    WRITTEN[digest] = {"src": target.name, "w": im.width, "h": im.height, "bytes": target.stat().st_size}
    return WRITTEN[digest]


def fractions(source: Source, marks: list[dict], whole: bool) -> list[list[float] | None]:
    """Each mark as fractions of the picture. In the phone's crop a mark may be cut, or fall outside (null); never in the whole picture."""
    out: list[list[float] | None] = []
    w, h = source.image.size
    for m in marks:
        x0, y0, x1, y1 = source.px(m["at"])
        seen = max(0, min(w, x1) - max(0, x0)) * max(0, min(h, y1) - max(0, y0)) / ((x1 - x0) * (y1 - y0))
        inside = seen > 0.4
        if whole and seen < 0.98:
            raise SystemExit(f"mark outside its picture: {m}")
        x0, y0, x1, y1 = max(0, x0 / w), max(0, y0 / h), min(1, x1 / w), min(1, y1 / h)
        out.append([round(v, 4) for v in (x0, y0, x1 - x0, y1 - y0)] if inside else None)
    if not any(out):
        raise SystemExit(f"no mark is inside the phone's crop: {marks}")
    return out


def pair(tutorial: str, pic: dict, views: Path, stem: str, work: Path, cache: dict) -> dict:
    """The after and before of one picture, whole and as its phone crop, with the marks of each."""
    entry: dict = {}
    for moment in ("after", "before"):
        if moment not in pic:
            continue
        source = picture(tutorial, pic[moment], work, cache)
        shown = {"wide": save(source, views, f"{stem}-{moment}", WIDE)}
        if "phone" in pic and not source.svg:
            part = source.crop(pic["phone"])
            shown["phone"] = save(part, views, f"{stem}-{moment}-s", PHONE)
            if moment == "after":
                entry["phoneMarks"] = fractions(part, pic["marks"], False)
        entry[moment] = shown
        if moment == "after":
            entry["marks"] = fractions(source, pic["marks"], True)
    return entry


def build(tutorial: str) -> None:
    folder = HERE / tutorial
    spec = stepkit.read_spec(folder)
    # A tutorial has steps, each with one or two pictures; find-the-fault has cases, each wrong and right.
    kind, parts = ("cases", ("wrong", "right")) if "cases" in spec else ("steps", ("picture", "also"))
    views = folder / "views"
    shutil.rmtree(views, ignore_errors=True)
    views.mkdir()
    work = CACHE / "tutorial-states" / tutorial / ".work"
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    reports = json.loads((CACHE / "tutorial-states" / tutorial / "reports.json").read_text())
    states = {}
    for name in spec["states"]:
        source = CACHE / "tutorial-states" / tutorial / name
        files = sorted(p for p in source.rglob("*") if p.is_file())
        stepkit.zip_state(views / f"{name}.zip", source, name, files)
        counts = {k: len(v) for k, v in reports[name].items() if v or k != "unrouted"}
        states[name] = {"zip": f"{name}.zip", "bytes": (views / f"{name}.zip").stat().st_size, **counts,
                        "board": (source / f"{name}.kicad_pcb").exists(), "schematic": (source / f"{name}.kicad_sch").exists()}
    cache: dict = {}
    steps = {}
    for key, step in spec[kind].items():
        steps[key] = {part: pair(tutorial, step[part], views, f"{key}{'' if part == 'picture' else f'-{part}'}", work, cache)
                      for part in parts if part in step}
    shutil.rmtree(work)
    version = subprocess.run(["kicad-cli", "version"], capture_output=True, text=True, check=True).stdout.strip()
    (views / "index.json").write_text(json.dumps({"kicad": version, "states": states, kind: steps}, indent=1) + "\n")
    total = sum(p.stat().st_size for p in views.iterdir())
    print(f"{tutorial}: {len(states)} states, {len(steps)} {kind}, {total / 1024:.0f} KB")
