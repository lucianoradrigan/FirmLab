#!/usr/bin/env sh
# FirmLab Etapa 25.3: the Raspberry Pi Zero 2 W input model, from its measures (all in Docker).
#   scripts/zero2w.sh [--header]  → trabajo/raspberry-pi-zero-2w/fuente/board.glb (or board-header.glb)
# Then: scripts/placa.sh raspberry-pi-zero-2w && scripts/liviana.sh raspberry-pi-zero-2w
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
w=trabajo/raspberry-pi-zero-2w/fuente
mkdir -p "$w"
name=board
[ "${1:-}" = "--header" ] && name=board-header
COPY="Raspberry Pi Zero 2 W: own model by FirmLab contributors (MIT), from Raspberry Pi Ltd's mechanical drawing and test pad sheet"
docker run --rm --name "banco-modelos-blender-$$" --cpus 2 -u "$(id -u):$(id -g)" -v "$repo:/w" -w /w banco-blender:4.5 \
  blender -b --factory-startup -P scripts/zero2w.py -- placas/raspberry-pi-zero-2w.medidas.json "$w/$name.raw.glb" "$@" 2>&1 | grep -E "ZERO2W|Error|Traceback" || true
test -s "$w/$name.raw.glb"
python3 -I scripts/sellar.py "$w/$name.raw.glb" "$w/$name.sellado.glb" 65 30 "$COPY"
docker run --rm --name "banco-modelos-node-$$" -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/w" -w /w node:24.14.0-slim \
  node tools-node/node_modules/gltfpack/cli.js -i "$w/$name.sellado.glb" -o "$w/$name.glb" -cc -kn -ke -km
# gltfpack drops the root extras: put them back.
python3 -I scripts/sellar.py "$w/$name.glb" "$w/$name.glb" 65 30 "$COPY"
