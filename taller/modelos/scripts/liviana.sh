#!/usr/bin/env sh
# Etapa 20.7 de FirmLab: la versión liviana de una placa rediseñada, para la calidad básica (un equipo
# que dibuja 3D por software). Parte del mismo modelo que la entrega (trabajo/<id>/named.glb, después
# de Blender y con los nombres restaurados) y, según la clave "liviana" de placas/<id>.json:
#   sin_material  quita las primitivas de esos materiales (la IM-V2: sus pads de cobre como geometría);
#   ratio         reduce los triángulos con gltfpack -si <ratio> -sa (simplificación agresiva);
#   sin_barniz    quita la capa de barniz (clearcoat), que en software cuesta cada píxel dos veces;
#   texturas_px   deja las texturas en ese tamaño como máximo.
# gltfpack mueve vértices, nunca nodos: las anclas y las piezas con nombre quedan donde estaban, y
# validar.py lo comprueba (0,01 mm), igual que en la entrega. Solo la caja contenedora tiene 1 mm de
# tolerancia (--liviana): la simplificación redondea las esquinas de los conectores más altos.
#   scripts/liviana.sh <id>  → entregas/<id>/board-lite.glb si valida
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
id=$1
cd "$repo"
cfg=placas/$id.json
w=trabajo/$id
test -s "$w/named.glb" || { echo "falta $w/named.glb: corre antes scripts/placa.sh $id" >&2; exit 1; }
# The reference is the model placa.sh started from: the clone's (its commit, in original.glb) or,
# for a model built elsewhere (FirmLab Etapa 25: the Uno from Arduino's design), the config's input.
src=$(python3 -I -c "import json,sys; print(json.load(open(sys.argv[1]))['entrada'])" "$cfg")
case $src in vendor/firmlab/*) src=$w/original.glb ;; esac
get() { python3 -I -c "import json,sys; v=(json.load(open(sys.argv[1])).get('liviana') or {}).get(sys.argv[2], sys.argv[3]); print(' '.join(v) if isinstance(v, list) else v)" "$cfg" "$1" "$2"; }
ratio=$(get ratio 0.05)
px=$(get texturas_px 0)
barniz=$(get sin_barniz False)
node() { nice docker run --rm --name "banco-modelos-node-$$" --cpus 2 -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/w" -w /w node:24.14.0-slim node "$@"; }
cp "$w/named.glb" "$w/liviana.in.glb"
for m in $(get sin_material ""); do
  python3 -I scripts/sin_material.py "$w/liviana.in.glb" "$w/liviana.in.glb.tmp" "$m" && mv "$w/liviana.in.glb.tmp" "$w/liviana.in.glb"
done
node tools-node/node_modules/gltfpack/cli.js -i "$w/liviana.in.glb" -o "$w/liviana.packed.glb" -cc -kn -ke -km -si "$ratio" -sa -se 0.0005
if [ "$barniz" = "True" ]; then python3 -I scripts/sin_barniz.py "$w/liviana.packed.glb" "$w/liviana.packed.glb"; fi
if [ "$px" != "0" ]; then python3 -I scripts/texturas_1024.py "$w/liviana.packed.glb" "$w/liviana.packed.glb" "$px"; fi
note="Materials and finish redone in Blender 4.5.18 LTS; the light model for the basic 3D quality (gltfpack -si $ratio -sa; see scripts/liviana.sh)."
python3 -I scripts/restaurar.py raiz "$w/liviana.packed.glb" "$src" "$w/liviana.glb" 1.0 "$note"
node tools-node/desempacar.mjs "$w/liviana.glb" "$w/liviana.plain.glb"
if python3 -I scripts/validar.py "$cfg" "$src" "$w/orig.plain.glb" "$w/liviana.glb" "$w/liviana.plain.glb" "$w/validacion-liviana.json" --liviana; then
  cp "$w/liviana.glb" "entregas/$id/board-lite.glb"
  cp "$w/validacion-liviana.json" "entregas/$id/validacion-liviana.json"
  echo "LIVIANA entregas/$id/board-lite.glb"
else
  rm -f "entregas/$id/board-lite.glb"
  echo "NO VALIDA: $w/validacion-liviana.json" >&2
  exit 1
fi
