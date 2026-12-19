#!/usr/bin/env sh
# R.6: scripts/exportar-dibujo.sh <id>  →  trabajo/<id>/dibujo.glb (the viewer on 5293 must run)
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
id=$1
mkdir -p "$repo/trabajo/$id"
docker run --rm --name "banco-modelos-pw-$$" --cpus 2 --network host -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/w" \
  mcr.microsoft.com/playwright:v1.65.2-noble sh -c \
  "mkdir -p /tmp/pw && cd /tmp/pw && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@1.65.2 && node /w/scripts/exportar-dibujo.mjs http://127.0.0.1:5293 $id /w/trabajo/$id/crudo.glb"
dims=$(python3 -I -c "import json,sys; d=json.load(open(sys.argv[1]))['dimensions']; print(d['width'], d['height'])" "$repo/vendor/firmlab/packs/boards/$id/board.json")
# shellcheck disable=SC2086
python3 -I "$repo/scripts/restaurar.py" marco "$repo/trabajo/$id/crudo.glb" "$repo/trabajo/$id/dibujo.glb" $dims \
  "FirmLab course model, drawn in code ($id), exported from the viewer with three.js GLTFExporter by firmlab-modelos"
