#!/usr/bin/env sh
# FirmLab Línea P (P4.2): the ESP32-S3-WROOM-1 module's model, from its measures (all in Docker).
#   scripts/wroom.sh  → trabajo/esp32-s3-wroom-1/board.glb
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
w=trabajo/esp32-s3-wroom-1
mkdir -p "$w"
COPY="ESP32-S3-WROOM-1 module: own model by FirmLab contributors (MIT), from the measures of Espressif's data sheet"
docker run --rm --name "banco-modelos-blender-$$" --cpus 2 -u "$(id -u):$(id -g)" -v "$repo:/w" -w /w banco-blender:4.5 \
  blender -b --factory-startup -P scripts/wroom.py -- placas/esp32-s3-wroom-1.medidas.json "$w/raw.glb" 2>&1 | grep -E "WROOM|Error|Traceback|line [0-9]" || true
test -s "$w/raw.glb"
python3 -I scripts/sellar.py "$w/raw.glb" "$w/board.glb" 25.5 18 "$COPY"
ls -l "$w/board.glb"
