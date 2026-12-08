#!/bin/sh
# Ejecuta un firmware de PlatformIO (firmware.factory.bin) en QEMU ESP32-S3 (spike Etapa 1).
# Uso (dentro de embedded-ia/emulator-qemu):  run.sh <dir de build> [segundos] [opciones extra de QEMU]
set -eu
build="$1"; secs="${2:-15}"; shift 2 || shift $#
out="${TMPDIR:-/tmp}/qemu-flash.bin"
# La placa N16R8 declara 16 MB de flash: QEMU necesita la imagen completa de ese tamaño.
cp "$build/firmware.factory.bin" "$out"
truncate -s 16M "$out"
exec timeout --foreground "$secs" qemu-system-xtensa -nographic -machine esp32s3 \
  -drive file="$out",if=mtd,format=raw -serial mon:stdio "$@"
