#!/usr/bin/env python3
"""Collects the rendered tutorial videos for the web build (make tutorial-videos).

    python3 publish.py <cache dir> <tutorial>...

Copies each tutorial's MP4, WebM, captions and poster from <cache>/work/<id>/ to <cache>/public/
and rewrites <cache>/public/manifest.json from every video found there, sorted, so the web
guide (tools/tutorials/vite-plugin.ts) serves them in development and copies them into dist/.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path


def main(cache: Path, tutorials: list[str]) -> None:
    public = cache / "public"
    public.mkdir(parents=True, exist_ok=True)
    for t in tutorials:
        work = cache / "work" / t
        for src, dst in ((f"{t}.mp4", f"{t}.mp4"), (f"{t}.webm", f"{t}.webm"), ("poster.jpg", f"{t}.jpg"),
                         ("captions.en.vtt", f"{t}.en.vtt"), ("captions.es.vtt", f"{t}.es.vtt"),
                         ("scenes.json", f"{t}.scenes.json")):
            shutil.copyfile(work / src, public / dst)
    videos = []
    for scenes in sorted(public.glob("*.scenes.json")):
        t = scenes.name.removesuffix(".scenes.json")
        videos.append({
            "id": t, "mp4": f"{t}.mp4", "webm": f"{t}.webm", "poster": f"{t}.jpg",
            "seconds": round(json.loads(scenes.read_text())["seconds"], 1),
            "captions": {"en": f"{t}.en.vtt", "es": f"{t}.es.vtt"},
        })
    (public / "manifest.json").write_text(json.dumps({"videos": videos}, indent=2) + "\n")
    for v in videos:
        size = sum((public / v[k]).stat().st_size for k in ("mp4", "webm"))
        print(f"{v['id']}: {v['seconds']} s, {size / 1e6:.1f} MB (mp4 + webm)")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
