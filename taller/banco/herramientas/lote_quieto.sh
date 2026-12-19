#!/bin/sh
# Lote sin supervisión: quietud de la IMU y del magnetómetro, y reposo del sensor ambiental, a la
# vez, en cualquier placa con perfil. Tres sesiones (s01 ajusta, s02 valida, s03 de reserva).
#
#   herramientas/lote_quieto.sh <placa> <chip> <puerto> [segundos=1200] [condiciones]
#
# La placa tiene que tener el firmware de captura compilado para ella (herramientas/compilar.py).
# Los sensores son los del perfil (placas/<placa>/placa.json). Escribe en crudo/<placa>/lote/.
set -e
[ $# -ge 3 ] || { sed -n '2,8p' "$0"; exit 2; }
PLACA=$1; CHIP=$2; PUERTO=$3; SEGUNDOS=${4:-1200}
CONDICIONES=${5:-"sin supervisión: placa quieta donde la dejó el dueño, sin tocarla"}
cd "$(dirname "$0")/.."
python3 -I herramientas/perfil.py "$PLACA"
for s in s01 s02 s03; do
  docker run --rm --name "banco-py-captura-$PLACA" --device "$PUERTO" --group-add dialout \
    -u "$(id -u):$(id -g)" -v /etc/localtime:/etc/localtime:ro -v "$PWD:/banco" -w /banco banco-py:1 \
    python -I herramientas/capturar.py --placa "$PLACA" --chip "$CHIP" --puerto "$PUERTO" \
      --escenario quieto --sesion "$s" --duracion "$SEGUNDOS" \
      --cfg "bmi270 odr=100 acc=8 gyr=500" --cfg "bmm350 odr_mhz=25000 avg=2" --cfg "bme688 periodo_ms=1000" \
      --condiciones "$CONDICIONES" --base "crudo/$PLACA/lote"
done
echo LOTE_TERMINADO
