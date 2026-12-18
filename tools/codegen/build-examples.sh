#!/bin/sh
# Etapa 20.4: genera los proyectos de ejemplo del generador de código (apps/web/src/domain/codegen/
# examples.ts) y compila cada uno con su toolchain, sin red:
#   - ESP-IDF 5.5.5 (imagen espressif/idf:v5.5.5): idf.py build;
#   - Uno y NUCLEO: PlatformIO de la imagen firmlab/build-worker, con los paquetes de .cache/platformio
#     (Etapa 22: también los sketches de Arduino-ESP32 y STM32duino, con su platformio.ini);
#   - Python: py_compile.
# Uso: sh tools/codegen/build-examples.sh [ejemplo…]. Corre solo: no en paralelo con make check.
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$REPO/.cache/codegen-examples
WEB_IMAGE=${WEB_IMAGE:-firmlab/web:dev}
BUILD_IMAGE=${BUILD_IMAGE:-firmlab/build-worker:dev}
IDF_IMAGE=${IDF_IMAGE:-espressif/idf:v5.5.5}
rm -rf "$OUT" && mkdir -p "$OUT"
docker run --rm --name banco-codegen-gen -u "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -e CODEGEN_OUT=/repo/.cache/codegen-examples \
  -v "$REPO:/repo" -w /repo/apps/web "$WEB_IMAGE" npx vitest run src/domain/codegen/generate.test.ts >/dev/null
only="$*"
ok=""; bad=""
run() { # nombre, comando…
  name=$1; shift
  if "$@" > "$OUT/$name.log" 2>&1; then ok="$ok $name"; echo "ok    $name"; else bad="$bad $name"; echo "FALLA $name (ver .cache/codegen-examples/$name.log)"; tail -n 15 "$OUT/$name.log"; fi
}
for ex in $(ls "$OUT" | grep -v '\.log$'); do
  [ -n "$only" ] && ! echo " $only " | grep -q " $ex " && continue
  for dir in "$OUT/$ex"/*/; do
    board=$(basename "$dir")
    name="$ex-$board"
    if [ -f "$dir/main/app_main.c" ]; then
      run "$name" docker run --rm --name "banco-codegen-idf-$$" --network none --cpus 3 -u "$(id -u):$(id -g)" -e HOME=/tmp \
        -e IDF_COMPONENT_MANAGER=0 -v "$dir:/p" -w /p "$IDF_IMAGE" sh -c "idf.py -B /tmp/build set-target esp32s3 >/dev/null && idf.py -B /tmp/build build"
    elif [ -f "$dir/src/lab/project.c" ]; then
      run "$name" docker run --rm --name "banco-codegen-st-$$" --network none --cpus 2 -u "$(id -u):$(id -g)" -e HOME=/tmp \
        -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
        -v "$REPO:/repo" -w "/repo/.cache/codegen-examples/$ex/$board" "$BUILD_IMAGE" pio run
    elif [ -f "$dir/platformio.ini" ] && ls "$dir"/*/*.ino >/dev/null 2>&1; then
      # Etapa 22: un sketch de Arduino-ESP32 o de STM32duino trae su platformio.ini (src_dir = el
      # sketch): PlatformIO lo compila como el IDE, con el preprocesado del .ino.
      run "$name" docker run --rm --name "banco-codegen-ard-$$" --network none --cpus 3 -u "$(id -u):$(id -g)" -e HOME=/tmp \
        -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
        -v "$REPO:/repo" -w "/repo/.cache/codegen-examples/$ex/$board" "$BUILD_IMAGE" pio run
    elif ls "$dir"/*/*.ino >/dev/null 2>&1; then
      sketch=$(dirname "$(ls "$dir"/*/*.ino | head -n 1)")
      # Como lo compila el runner (lab PROYECTO): el sketch como main.cpp, sin el preprocesado del
      # .ino, que es más estricto (cada función declarada antes de usarse).
      mkdir -p "$dir/pio/src" && cp "$sketch"/* "$dir/pio/src/" && cp "$REPO/packs/firmware/arduino-uno-r3/platformio.ini" "$dir/pio/"
      mv "$dir/pio/src/$(basename "$sketch").ino" "$dir/pio/src/main.cpp"
      run "$name" docker run --rm --name "banco-codegen-uno-$$" --network none --cpus 2 -u "$(id -u):$(id -g)" -e HOME=/tmp \
        -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
        -v "$REPO:/repo" -w "/repo/.cache/codegen-examples/$ex/$board/pio" "$BUILD_IMAGE" pio run
    elif [ -f "$dir/main.py" ]; then
      run "$name" docker run --rm --name "banco-codegen-py-$$" --network none -u "$(id -u):$(id -g)" \
        -v "$dir:/p:ro" -w /p python:3.13.18-slim-bookworm python3 -I -X pycache_prefix=/tmp/pyc -m py_compile $(cd "$dir" && ls *.py)
    fi
  done
done
echo "compilan:${ok:- ninguno}"
echo "fallan:${bad:- ninguno}"
[ -z "$bad" ]
