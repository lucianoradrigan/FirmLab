"""Etapa 25.2: writes the UNO R3 model's anchors (anchors.json of uno-oficial.sh) into the kit.

    python3 -I tools/board3d/uno_install.py <anchors.json>

board.json → anchors[].at (the model's anchor:<part> nodes, which step_board.py placed at these
values) and model {file, license, frame, lite, notice}; platform.json → parts[].anchor (the same point).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

PACK = Path(__file__).resolve().parents[2] / "packs/boards/arduino-uno-r3"


def write(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main(anchors_path: str) -> None:
    at = json.loads(Path(anchors_path).read_text(encoding="utf-8"))
    kit = json.loads((PACK / "board.json").read_text(encoding="utf-8"))
    for a in kit["anchors"]:
        a["at"] = at[a["part"]]
    kit["model"] = {
        "file": "models/board.glb",
        "license": "CC-BY-SA-4.0",
        "frame": "board",
        "lite": "models/board-lite.glb",
        "notice": "models/LICENSE-board-model.txt",
    }
    write(PACK / "board.json", kit)
    platform = json.loads((PACK / "platform.json").read_text(encoding="utf-8"))
    for p in platform["parts"]:
        p["anchor"] = at[p["id"]]
    write(PACK / "platform.json", platform)
    print(f"{len(kit['anchors'])} anchors written to board.json and platform.json")


if __name__ == "__main__":
    main(sys.argv[1])
