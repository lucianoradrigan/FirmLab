#!/bin/sh
# Línea P, P7.3: compila ESPA-01 y lo recorre paso a paso con GDB en QEMU, sin red ni puertos hacia afuera.
#   sh tools/gdb-probe/run.sh
# GDB es el que PlatformIO baja con la plataforma (.cache/platformio, make bootstrap).
set -eu
cd "$(dirname "$0")/../.."
REPO=$PWD
job=.cache/gdb-probe
mkdir -p "$job/src"
cp packs/firmware/esp32-arduino/platformio.ini "$job/"
cp -r packs/firmware/esp32-arduino/include "$job/"
cp packs/firmware/esp32-arduino/labs/ESPA-01/src/main.cpp "$job/src/"
docker run --rm --name "banco-gdb-build-$$" --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
  -v "$REPO/.cache/platformio:/repo/.cache/platformio" -v "$REPO/$job:/job" -w /job \
  firmlab/build-worker:dev pio run -e devkitc1 >"$job/build.log" 2>&1
for icount in "" "-icount shift=2,sleep=off"; do
  echo "== QEMU ${icount:-sin icount}"
  docker run --rm --name "banco-gdb-$$" --network none --memory 1g -u "$(id -u):$(id -g)" -e HOME=/tmp -e ICOUNT="$icount" \
    -v "$REPO/tools/gdb-probe:/w:ro" -v "$REPO/$job:/job:ro" \
    -v "$REPO/.cache/platformio/packages/tool-xtensa-esp-elf-gdb:/gdb:ro" \
    --entrypoint python3 firmlab/emulator-qemu-edu:dev -I /w/probe.py
done
