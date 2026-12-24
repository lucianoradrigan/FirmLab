#!/bin/sh
# Compila un lab de sensores de la ESP32 a WebAssembly (Etapa 17.5), dentro de la imagen
# firmlab/wasm-worker (wasi-sdk). Lo usan el runner (código del alumno) y build-drivers.sh (los
# .wasm de referencia del perfil Lite): las dos vías compilan con las mismas opciones.
#
# Uso: compile.sh <repo> <salida.wasm> <bloque> <carpeta con los .c/.h del alumno>
#   <bloque>: firmlab-i2c, bme688, bmi270, bmm350 o fxl6408 (packs/blocks/<bloque>), o foc
#   (packs/wasm-labs/foc, línea T: un algoritmo en C contra un motor modelado, sin bloque).
# Los archivos del alumno reemplazan a los del bloque con el mismo nombre (main.c, bme688.c…).
set -eu
repo="$1"; out="$2"; block="$3"; src="$4"
compat="$repo/tools/wasm/compat"
blocks="$repo/packs/blocks"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Las fuentes del bloque (salvo firmlab_i2c.c, que reemplaza la capa) y su ejemplo como main.c.
if [ -d "$repo/packs/wasm-labs/$block" ]; then
  cp "$repo/packs/wasm-labs/$block"/*.c "$repo/packs/wasm-labs/$block"/*.h "$work/"
elif [ "$block" != firmlab-i2c ]; then
  for f in "$blocks/$block"/*.c; do cp "$f" "$work/"; done
  cp "$blocks/$block"/include/*.h "$work/"
fi
if [ -d "$blocks/$block/example" ]; then cp "$blocks/$block/example/main.c" "$blocks/$block/example/board_pins.h" "$work/"; fi
for f in "$src"/*; do
  [ -f "$f" ] || continue
  case "$f" in *.c|*.h) cp "$f" "$work/" ;; esac
done
# Sin rutas absolutas en el binario: se compila desde la carpeta de trabajo, con nombres cortos.
cd "$work"
exec clang --target=wasm32-wasip1 -O2 -std=gnu11 -Wall -Wextra -Wno-unused-parameter \
  -ffile-prefix-map="$work"=. -ffile-prefix-map="$compat"=compat \
  -I. -I"$compat/include" -I"$blocks/firmlab-i2c/include" \
  -Wl,-z,stack-size=131072 -Wl,--strip-all \
  -o "$out" ./*.c "$compat/firmlab_wasm.c" -lm
