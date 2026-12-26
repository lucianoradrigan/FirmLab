#!/bin/sh
# Etapa 20.5: KiCad acepta lo que FirmLab exporta. Para cada proyecto de ejemplo
# (apps/web/src/domain/codegen/examples.ts):
#   1. la prueba del esquemático escribe .net y .kicad_sch en .cache/schematic;
#   2. kicad-cli 10 (imagen kicad/kicad) corre el ERC del .kicad_sch y exporta su netlist;
#   3. compare_netlists.py comprueba que la netlist de KiCad es la de FirmLab.
# Sin red. Uso: sh tools/schematic/kicad-check.sh
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$REPO/.cache/schematic
KICAD_IMAGE=${KICAD_IMAGE:-kicad/kicad:10.0.8-full}
WEB_IMAGE=${WEB_IMAGE:-firmlab/web:dev}
rm -rf "$OUT" && mkdir -p "$OUT"
docker run --rm --name banco-schematic-gen -u "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -e SCHEMATIC_OUT=/repo/.cache/schematic \
  -v "$REPO:/repo" -w /repo/apps/web "$WEB_IMAGE" npx vitest run src/domain/schematic/schematic.test.ts src/domain/circuit >/dev/null
bad=0
# Línea P, P1: los chips sueltos, contra los símbolos y las huellas de KiCad.
docker run --rm --name "banco-chips-$$" --network none --cpus 2 -e HOME=/tmp -v "$REPO:/repo:ro" --entrypoint python3 "$KICAD_IMAGE" -I /repo/tools/schematic/check_chips.py /repo/packs || bad=1
for dir in "$OUT"/*/; do
  id=$(basename "$dir")
  docker run --rm --name "banco-kicad-$$" --network none --cpus 2 -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$dir:/p" -w /p "$KICAD_IMAGE" sh -c \
    "kicad-cli sch erc --format json --severity-error -o erc.json $id.kicad_sch >/dev/null && kicad-cli sch export netlist --format kicadsexpr -o kicad.net $id.kicad_sch >/dev/null"
  errors=$(python3 -I -c "import json,sys; d=json.load(open(sys.argv[1])); print(sum(len(s.get('violations', [])) for s in d.get('sheets', [])))" "$dir/erc.json")
  result=$(python3 -I "$REPO/tools/schematic/compare_netlists.py" "$dir/$id.net" "$dir/kicad.net") || bad=1
  echo "$id: ERC $errors errores; $result"
  [ "$errors" = 0 ] || bad=1
done
exit $bad
