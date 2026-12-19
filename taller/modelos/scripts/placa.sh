#!/usr/bin/env sh
# One board end to end: scripts/placa.sh <id>
#   unpack (meshopt → plain, names stashed) → Blender (scripts/redisenar.py) → names restored →
#   gltfpack 1.1.0 → copyright and frame restored → unpacked again → validated → metrics.
# Only a board that passes the validation is copied to entregas/<id>/board.glb.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
id=$1
cd "$repo"
cfg=placas/$id.json
src=$(python3 -I -c "import json,sys; print(json.load(open(sys.argv[1]))['entrada'])" "$cfg")
flags=$(python3 -I -c "import json,sys; print(' '.join(json.load(open(sys.argv[1])).get('gltfpack', ['-cc','-kn','-ke','-km'])))" "$cfg")
strength=$(python3 -I -c "import json,sys; print((json.load(open(sys.argv[1])).get('horneado') or {}).get('fuerza', 1.0))" "$cfg")
note=$(python3 -I -c "import json,sys; print(json.load(open(sys.argv[1])).get('nota_rediseno', 'Materials and finish redone in Blender 4.5.18 LTS; geometry and parts unchanged.'))" "$cfg")
w=trabajo/$id
mkdir -p "$w" "entregas/$id"
# A model of the clone is read from its commit (ee8521f), never from the working tree: the tree may
# hold a redesigned model put there for the after captures (scripts/clon-modelos.sh).
case $src in
  vendor/firmlab/*)
    git -C vendor/firmlab show "HEAD:${src#vendor/firmlab/}" > "$w/original.glb"
    src=$w/original.glb ;;
esac
node() { docker run --rm --name "banco-modelos-node-$$" --cpus 2 -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/w" -w /w node:24.14.0-slim node "$@"; }
node tools-node/desempacar.mjs "$src" "$w/in.stash.glb" --stash
node tools-node/desempacar.mjs "$src" "$w/orig.plain.glb"
nice docker run --rm --name "banco-modelos-blender-$$" --cpus 2 -e FM_REUSAR="${FM_REUSAR:-0}" -u "$(id -u):$(id -g)" -v "$repo:/w" -w /w banco-blender:4.5 \
  blender -b --factory-startup -P scripts/redisenar.py -- "$cfg" "$w/in.stash.glb" "$w/blender.glb" "$w/reporte.json" 2>&1 \
  | grep -E "REDISENO|Error|Traceback|rror:" || true
test -s "$w/blender.glb"
python3 -I scripts/restaurar.py nombres "$w/blender.glb" "$w/named.glb"
# shellcheck disable=SC2086
node tools-node/node_modules/gltfpack/cli.js -i "$w/named.glb" -o "$w/packed.glb" $flags
python3 -I scripts/restaurar.py raiz "$w/packed.glb" "$src" "$w/final.glb" "$strength" "$note"
node tools-node/desempacar.mjs "$w/final.glb" "$w/final.plain.glb"
if python3 -I scripts/validar.py "$cfg" "$src" "$w/orig.plain.glb" "$w/final.glb" "$w/final.plain.glb" "$w/validacion.json"; then :; fi
python3 -I scripts/metricas.py "$id" "$src" "$w/orig.plain.glb" "$w/final.glb" "$w/final.plain.glb" "$w/reporte.json" "$w/validacion.json" "entregas/$id/metricas.json"
if python3 -I -c "import json,sys; sys.exit(0 if json.load(open(sys.argv[1]))['ok'] else 1)" "$w/validacion.json"; then
  cp "$w/final.glb" "entregas/$id/board.glb"
  echo "ENTREGADA entregas/$id/board.glb"
else
  rm -f "entregas/$id/board.glb"
  echo "NO PASA: ver $w/validacion.json"
fi
