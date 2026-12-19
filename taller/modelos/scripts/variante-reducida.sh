#!/usr/bin/env sh
# R.5, optional: a lighter variant of a redesigned board (fewer triangles), apart from the delivery.
#   scripts/variante-reducida.sh <id> [ratio]  → entregas/<id>/variante-reducida.glb if it validates
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
id=$1
ratio=${2:-0.5}
cd "$repo"
w=trabajo/$id
node() { nice docker run --rm --name "banco-modelos-node-$$" --cpus 2 -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/w" -w /w node:24.14.0-slim node "$@"; }
node tools-node/node_modules/gltfpack/cli.js -i "$w/named.glb" -o "$w/reducida.packed.glb" -cc -kn -ke -km -si "$ratio" -se 0.0005
note="Materials and finish redone in Blender 4.5.18 LTS; triangles reduced with gltfpack -si $ratio (a variant for review, not the delivered model)."
python3 -I scripts/restaurar.py raiz "$w/reducida.packed.glb" "$w/original.glb" "$w/reducida.glb" 1.0 "$note"
node tools-node/desempacar.mjs "$w/reducida.glb" "$w/reducida.plain.glb"
if python3 -I scripts/validar.py "placas/$id.json" "$w/original.glb" "$w/orig.plain.glb" "$w/reducida.glb" "$w/reducida.plain.glb" "$w/validacion-reducida.json"; then
  cp "$w/reducida.glb" "entregas/$id/variante-reducida.glb"
  cp "$w/validacion-reducida.json" "entregas/$id/validacion-variante-reducida.json"
  echo "VARIANTE entregas/$id/variante-reducida.glb"
fi
