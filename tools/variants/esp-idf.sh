#!/bin/sh
# Compila las versiones ESP-IDF de los labs MOD y POT (packs/firmware/esp-idf/labs) con espressif/idf:v5.5.5,
# sin red. Con BIN=1 deja además la imagen completa de la flash en .cache/esp-idf/<ID>.bin (para QEMU).
#   tools/variants/esp-idf.sh            # todos
#   tools/variants/esp-idf.sh POT-01 POT-03
set -u
cd "$(dirname "$0")/../.."
SRC=packs/firmware/esp-idf/labs
OUT=.cache/esp-idf
IMAGE=${IDF_IMAGE:-espressif/idf:v5.5.5}
mkdir -p "$OUT"
# Un solo contenedor: los labs comparten la configuración y se compilan uno tras otro.
docker run --rm --name "banco-esp-idf-$$" --network none --cpus 6 -u "$(id -u):$(id -g)" -e HOME=/tmp -e IDF_COMPONENT_MANAGER=0 \
  -e BIN="${BIN:-}" -v "$PWD/$SRC:/src:ro" -v "$PWD/$OUT:/out" "$IMAGE" sh -c '
  fail=0
  for lab in "$@"; do
    mkdir -p "/tmp/$lab" && cp -r "/src/$lab/." "/tmp/$lab/" && cd "/tmp/$lab" || exit 1
    if { idf.py -D IDF_TARGET=esp32s3 build; } >"/out/$lab.log" 2>&1; then
      warned=$(grep -c "main\.c:.*warning:" "/out/$lab.log")
      echo "ok    $lab ($warned avisos)"
      [ "$warned" = 0 ] || fail=1
      if [ -n "$BIN" ]; then (cd build && esptool.py --chip esp32s3 merge_bin -o "/out/$lab.bin" @flash_args >/dev/null) || fail=1; fi
    else
      echo "FALLA $lab"; grep -m4 "error:" "/out/$lab.log"; fail=1
    fi
  done
  exit $fail' sh ${*:-$(cd "$SRC" && ls)}
