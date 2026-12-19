#!/usr/bin/env sh
# Points the clone's viewer (5293) at the redesigned models, or back at FirmLab's own:
#   scripts/clon-modelos.sh nuevos [ids…]     copies entregas/<id>/board.glb over the model the pack shows;
#                                             the drawn boards (ESP32, NUCLEO) switch to it in board.json
#   scripts/clon-modelos.sh originales        git checkout of the packs (nothing in the clone is committed)
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
clone="$repo/vendor/firmlab"
mode=$1
shift
if [ "$mode" = originales ]; then
  git -C "$clone" checkout -- packs/boards
  git -C "$clone" clean -fdq packs/boards
  echo "clon: modelos originales"
  exit 0
fi
ids=${*:-"im-v2 arduino-uno-r3 raspberry-pi-zero-2w raspberry-pi-5 esp32-s3-devkitc1 nucleo-g474re"}
for id in $ids; do
  new="$repo/entregas/$id/board.glb"
  [ -f "$new" ] || { echo "sin entrega: $id"; continue; }
  python3 -I - "$clone/packs/boards/$id/board.json" "$new" <<'PY'
import json, shutil, sys
from pathlib import Path
board_json, new = Path(sys.argv[1]), sys.argv[2]
d = json.loads(board_json.read_text())
folder = board_json.parent
if "model" in d:                      # a kit
    target = folder / d["model"]["file"]
elif "procedural" in d.get("model3d", {}):  # drawn in code: show the GLB instead (Fase 2 decision)
    (folder / "models").mkdir(exist_ok=True)
    target = folder / "models/board.glb"
    d["model3d"] = {"src": "models/board.glb", "frame": "board"}
    board_json.write_text(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
else:
    target = folder / d["model3d"]["src"]
shutil.copyfile(new, target)
print(f"clon: {folder.name} → {target.relative_to(folder)}")
PY
done
