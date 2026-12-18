"""Trim the model pictures from renders.mjs to their content and write them as WebP for the web
(apps/web/src/assets/board-renders/<id>.webp).

    python3 tools/board3d/renders.py .cache/renders
"""

import json
import sys
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
WIDTH = 720  # 2x the largest tile on the home page


def main(folder: str) -> None:
    for png in sorted(Path(folder).glob("*.png")):
        img = Image.open(png).convert("RGBA")
        box = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
        if not box:
            raise SystemExit(f"{png.name}: empty picture")
        pad = 24
        crop = (max(box[0] - pad, 0), max(box[1] - pad, 0), min(box[2] + pad, img.width), min(box[3] + pad, img.height))
        img = img.crop(crop)
        # Etapa 21.6: where the picture was cut, for still-points.ts (the points of «mínima»).
        x0, y0, x1, y1 = crop
        (Path(folder) / f"{png.stem}.crop.json").write_text(json.dumps({"x": x0, "y": y0, "w": x1 - x0, "h": y1 - y0}))
        if img.width > WIDTH:
            img = img.resize((WIDTH, round(img.height * WIDTH / img.width)), Image.LANCZOS)
        dest = REPO / "apps" / "web" / "src" / "assets" / "board-renders" / f"{png.stem}.webp"
        dest.parent.mkdir(parents=True, exist_ok=True)
        img.save(dest, "WEBP", quality=82, method=6)
        print(f"{dest.relative_to(REPO)}: {img.width}x{img.height}, {dest.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".cache/renders")
