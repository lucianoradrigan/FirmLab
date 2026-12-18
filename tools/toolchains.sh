#!/bin/sh
# The PlatformIO toolchains and libraries the labs compile with (Etapa 12.3), downloaded once into
# .cache/platformio so compiling works offline afterwards. Runs inside the build-worker image, for
# `make bootstrap` and for `firmlab install --profile standard`:
#   docker compose -f infra/compose.yaml run --rm -T -w /repo build-worker sh tools/toolchains.sh
set -eu
cd /repo/upstream/esp-labs
for d in labs/*/; do
  if [ -f "$d/platformio.ini" ]; then
    pio pkg install -d "$d" >/dev/null
    echo "deps ok: $d"
  fi
done
# One real ESP32-S3 build: it fetches what `pkg install` leaves out (the framework's tools).
pio run -d labs/01-hello
pio pkg install -d /repo/packs/firmware/nucleo-g474re
pio pkg install -d /repo/packs/firmware/arduino-uno-r3
# Etapa 22: STM32duino (framework-arduinoststm32) para las variantes de la NUCLEO; las de
# Arduino-ESP32 usan la plataforma de esp-labs, ya instalada arriba.
pio pkg install -d /repo/packs/firmware/nucleo-g474re-arduino
pio pkg install -d /repo/packs/firmware/esp32-arduino
echo "toolchains ok"
