#!/bin/sh
# Compila los bloques ESP-IDF de packs/blocks para la ESP32-S3 con la toolchain del runner
# (Etapa 16.2), sin red, en la imagen firmlab/build-worker. Uso: sh tools/blocks/build-esp32.sh [id…]
# Sin ids, compila todos los bloques con "language": "c-esp-idf". Corre solo: no en paralelo
# con make check. Cada proyecto queda en .cache/blocks-build/<id> (build.log tiene la salida).
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
IMAGE=${BUILD_IMAGE:-firmlab/build-worker:dev}
ids="$*"
if [ -z "$ids" ]; then
  ids=$(cd "$REPO/packs/blocks" && grep -l '"language": "c-esp-idf"' */block.json | cut -d/ -f1)
fi
ok=""; bad=""
for id in $ids; do
  echo "=== $id"
  if docker run --rm --network none --cpus 2 --memory 3g \
      --cap-drop ALL --security-opt no-new-privileges -u "$(id -u):$(id -g)" \
      -e HOME=/tmp -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
      -e BLOCK="$id" -v "$REPO:/repo" -w /repo "$IMAGE" sh tools/blocks/build-one.sh; then
    ok="$ok $id"
  else
    bad="$bad $id"
  fi
done
echo "compilan:${ok:- ninguno}"
echo "fallan:${bad:- ninguno}"
[ -z "$bad" ]
