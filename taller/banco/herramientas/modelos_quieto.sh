#!/bin/sh
# Modelos de un lote de quietud (herramientas/lote_quieto.sh), para cualquier placa y chip:
# por cada sensor capturado, un modelo ruido-deriva y uno de reproducción, ajustados con s01 y
# validados con s02, y las capturas s01/s02 copiadas a la entrega.
#
#   herramientas/modelos_quieto.sh <carpeta del lote> [entregas/sensores]
#   p. ej. herramientas/modelos_quieto.sh crudo/im-v2/lote
#
# El sensor, la placa y el chip salen de los meta.json; los nombres y descripciones, de textos.py
# (más las notas_modelos del perfil de la placa). El BME688 va como escenario «reposo».
set -e
[ $# -ge 1 ] || { sed -n '2,10p' "$0"; exit 2; }
LOTE=$1; ENTREGA=${2:-entregas/sensores}
cd "$(dirname "$0")/.."
py() { docker run --rm -u "$(id -u):$(id -g)" -e MPLCONFIGDIR=/tmp -v "$PWD:/banco" -w /banco banco-py:1 python -I "$@"; }
for dir in "$LOTE"/*/quieto; do
  [ -d "$dir/s01" ] && [ -d "$dir/s02" ] || continue
  sensor=$(basename "$(dirname "$dir")")
  chip=$(py -c "import json,sys; print(json.load(open(sys.argv[1]))['chip'])" "$dir/s01/meta.json")
  esc=quieto; [ "$sensor" = bme688 ] && esc=reposo
  recorte=""; [ "$sensor" = bmi270 ] && recorte="--segundos 600"   # la entrega del sensor cabe en 20 MB
  for s in s01 s02; do py herramientas/exportar_capturas.py "$dir/$s" "$esc" $recorte --base "$ENTREGA"; done
  py herramientas/ajustar.py --escenario "$esc" --ajuste "$dir/s01" --validacion "$dir/s02" \
    --salida "$ENTREGA/$sensor/modelos/$sensor-$esc-$chip"
  py herramientas/ajustar_reproduccion.py --escenario "$esc" --ajuste "$dir/s01" --validacion "$dir/s02" \
    --salida "$ENTREGA/$sensor/modelos/$sensor-$esc-reproduccion-$chip"
done
py herramientas/validar_entrega.py "$(dirname "$ENTREGA")"
