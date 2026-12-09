#!/bin/sh
# La prueba de oro de la Etapa 16.3: compila el sketch GOLD-BLOCKS con los drivers de
# packs/blocks tal como están y deja el .hex en packages/sim-core/fixtures/uno/. Corre dentro
# de la imagen de compilación (lo llama `make uno-gold`), sin red: la plataforma atmelavr viene
# de `make bootstrap`.
set -eu
dir=/repo/.cache/blocks-build/uno-gold
mkdir -p "$dir/src"
cp /repo/packs/firmware/arduino-uno-r3/fixtures/GOLD-BLOCKS/src/main.cpp "$dir/src/main.cpp"
cat > "$dir/platformio.ini" <<'INI'
; Generado por tools/blocks/uno-gold.sh: el Uno con los bloques de sensores como librerías.
; firmlab-i2c se ignora (es el bus de ESP-IDF): de él solo se usa sensor_bus.h.
[env:uno]
platform = atmelavr@5.1.0
board = uno
framework = arduino
lib_extra_dirs = /repo/packs/blocks
lib_deps = bme688, bmi270, bmm350, fxl6408
lib_ignore = firmlab-i2c
lib_ldf_mode = chain
build_flags = -Wall -I/repo/packs/blocks/firmlab-i2c/include
INI
cd "$dir"
pio run -s
avr-size .pio/build/uno/firmware.elf 2>/dev/null || true
cp .pio/build/uno/firmware.hex /repo/packages/sim-core/fixtures/uno/GOLD-BLOCKS.hex
echo "GOLD-BLOCKS.hex listo"
