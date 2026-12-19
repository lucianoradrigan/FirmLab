#!/usr/bin/env sh
# FirmLab Etapa 28A: one part from its sheet, end to end (all in Docker, no sudo).
#   scripts/pieza.sh <id> [variant]  → trabajo/piezas/<id>[-variant].glb and .png, validated
# Then scripts/entregar.sh copies the validated parts to entregas/piezas/ with the manifest.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo"
id=$1
var=${2:-}
out=$id
[ -n "$var" ] && out=$id-$var
w=trabajo/piezas
mkdir -p "$w"
rm -f "$w/$out.raw.glb" "$w/$out.glb" "$w/$out.png"
docker run --rm --name "banco-piezas-blender-$$" --cpus 2 -u "$(id -u):$(id -g)" -v "$repo:/w" -w /w banco-blender:4.5 \
  blender -b --factory-startup -P scripts/pieza.py -- "piezas/$id.json" "$w/$out.raw.glb" $var --imagen "/w/$w/$out.png" 2>&1 \
  | grep -E "PIEZA|IMAGEN|Error|Traceback|line [0-9]|Exception" || true
test -s "$w/$out.raw.glb"
python3 -I scripts/extras_pieza.py "$w/$out.raw.glb" "$w/$out.raw.glb.extras.json" "$w/$out.glb"
python3 -I scripts/validar_pieza.py "$w/$out.glb" "$w/$out.raw.glb.ficha.json"
