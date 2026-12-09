#!/bin/sh
# Dentro de la imagen de compilación (lo llama build-esp32.sh): arma y compila el bloque $BLOCK.
# Muestra solo los avisos y errores de los archivos del bloque y la última línea de pio.
set -u
dir=/repo/.cache/blocks-build/$BLOCK
python3 -I /repo/tools/blocks/esp32_project.py /repo "$BLOCK" "$dir" || exit 1
cd "$dir" || exit 1
pio run > build.log 2>&1
status=$?
grep -E '(packs/blocks|src/)[^ ]*: (warning|error)' build.log | head -n 30
tail -n 1 build.log
[ $status -eq 0 ] && [ -f .pio/build/esp32s3/firmware.bin ]
