#!/bin/sh
# Línea P, P7.2: compila un ejemplo por cada librería de infra/docker/arduino-libs/libs.json, sin red, para
# el Uno y la ESP32-S3, con las que trae la imagen. El .hex del Uno queda en packages/sim-core/fixtures/libs,
# donde src/avr/libs.test.ts lo corre contra los modelos de las piezas.
#   sh tools/arduino-libs/build.sh [id…]
set -u
cd "$(dirname "$0")/../.."
REPO=$PWD
IMAGE=${BUILD_IMAGE:-firmlab/build-worker:dev}
LIBS=/opt/firmlab/arduino-libs
fail=0
mkdir -p packages/sim-core/fixtures/libs
for id in ${*:-$(ls tools/arduino-libs/examples)}; do
  for target in "arduino-uno-r3 uno" "esp32-arduino devkitc1"; do
    set -- $target
    job=.cache/arduino-libs/$id-$2
    mkdir -p "$job/src"
    cp "packs/firmware/$1/platformio.ini" "$job/"
    cp "tools/arduino-libs/examples/$id/main.cpp" "$job/src/"
    [ -d "packs/firmware/$1/include" ] && cp -r "packs/firmware/$1/include" "$job/"
    if docker run --rm --name "banco-libs-$$" --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \
        -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
        -e PLATFORMIO_LIB_EXTRA_DIRS=$LIBS \
        -v "$REPO/.cache/platformio:/repo/.cache/platformio" -v "$REPO/$job:/job" -w /job \
        "$IMAGE" pio run -e "$2" >"$job/build.log" 2>&1; then
      echo "ok    $id $2: $(grep -E '^(RAM|Flash):' "$job/build.log" | sed 's/.*(used/(used/' | tr '\n' ' ')"
      [ "$2" = uno ] && cp "$job/.pio/build/uno/firmware.hex" "packages/sim-core/fixtures/libs/$id.hex"
    else
      echo "FALLA $id $2 (log: $job/build.log)"; grep -m3 error "$job/build.log"; fail=1
    fi
  done
done
exit $fail
