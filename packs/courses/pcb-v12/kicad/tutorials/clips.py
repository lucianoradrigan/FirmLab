#!/usr/bin/env python3
"""Prepares a visual tutorial's clips for encoding: the frames shots.py recorded, with the captions
steps.json gives them in both languages.

    python3 clips.py <tutorial> <shots dir> <videos cache>

Writes <cache>/work/<tutorial>-<clip>/ with encode.sh (run in the ffmpeg image), the captions, the
poster and scenes.json, the same files render.py leaves, so publish.py collects both kinds. Files
of an earlier run are written over, and encode.sh reads only this run's number of frames. Prints
the ids it wrote.
"""
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

from render import timestamp

HERE = Path(__file__).resolve().parent
WIDTH = 960


def main(tutorial: str, shots: Path, cache: Path) -> None:
    spec = json.loads((HERE / tutorial / "steps.json").read_text())
    ids = []
    for clip in (s["clip"] for s in spec["steps"].values() if "clip" in s):
        name = f"{tutorial}-{clip['id']}"
        source = shots / tutorial / f"{clip['id']}.frames"
        pictures = sorted(source.glob("*.png"))
        fps = float((source / "fps").read_text())
        seconds = len(pictures) / fps
        if not 8 <= seconds <= 21:
            sys.exit(f"{name}: {seconds:.1f} s (a clip lasts 10 to 20)")
        work = cache / "work" / name
        (work / "frames").mkdir(parents=True, exist_ok=True)
        for i, p in enumerate(pictures):
            shutil.copyfile(p, work / "frames" / f"{i:04d}.png")
        # The poster shows the result, so the step is understood before pressing play.
        last = Image.open(pictures[-1]).convert("RGB")
        last.resize((WIDTH, round(last.height * WIDTH / last.width)), Image.LANCZOS).save(work / "poster.jpg", quality=80)
        starts = [c["at"] for c in clip["captions"]] + [seconds]
        if starts != sorted(starts):
            sys.exit(f"{name}: captions out of order or past the end ({seconds:.1f} s)")
        for lang in ("en", "es"):
            cues = [
                f"{timestamp(a)} --> {timestamp(b)}\n{c['text'][lang]}\n"
                for c, a, b in zip(clip["captions"], starts, starts[1:])
            ]
            (work / f"captions.{lang}.vtt").write_text("WEBVTT\n\n" + "\n".join(cues))
        (work / "scenes.json").write_text(json.dumps({"seconds": seconds}) + "\n")
        common = (
            f"-framerate {fps:.4f} -i frames/%04d.png -frames:v {round(seconds * 10)} "
            f"-vf scale={WIDTH}:-2:flags=lanczos,format=yuv420p -r 10 -map_metadata -1 -fflags +bitexact -flags:v +bitexact"
        )
        (work / "encode.sh").write_text("\n".join([
            "#!/bin/sh",
            "# Written by clips.py: joins the recorded frames into the clip.",
            "set -eu",
            f"ffmpeg -hide_banner -loglevel error -y {common} -c:v libx264 -preset slow -crf 26 -threads 1 -movflags +faststart {name}.mp4",
            f"ffmpeg -hide_banner -loglevel error -y {common} -c:v libvpx-vp9 -b:v 0 -crf 40 -deadline good -cpu-used 2 -row-mt 0 -threads 1 {name}.webm",
            "",
        ]))
        ids.append(name)
    print(" ".join(ids))


if __name__ == "__main__":
    main(sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3]))
