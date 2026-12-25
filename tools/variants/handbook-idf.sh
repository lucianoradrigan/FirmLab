#!/bin/sh
# Compila los labs ESP-2x del handbook de firmware (ESP-IDF) con espressif/idf:v5.5.5, sin red
# (Etapa 22: la matriz de frameworks los marca ✅ solo si compilan aquí).
#   tools/variants/handbook-idf.sh            # ESP-21…ESP-26
#   tools/variants/handbook-idf.sh ESP-22
# Cada lab se copia a .cache/handbook-idf/<id>/ (idf.py escribe sdkconfig junto al proyecto).
set -u
cd "$(dirname "$0")/../.."
SRC=packs/courses/firmware-v9/source/lab_projects/09_expanded
FIXES=packs/firmware/handbook-fixes
IMAGE=${IDF_IMAGE:-espressif/idf:v5.5.5}
OUT=.cache/handbook-idf
mkdir -p "$OUT"
fail=0
for lab in ${*:-$(cd "$SRC" && ls -d ESP-2*)}; do
  rm -rf "$OUT/$lab"
  cp -r "$SRC/$lab" "$OUT/$lab"
  # Lo que el handbook tiene mal y la guía muestra corregido (packs/firmware/handbook-fixes/README.md).
  if [ -d "$FIXES/$lab" ]; then cp -r "$FIXES/$lab/." "$OUT/$lab/"; fi
  if docker run --rm --name "banco-handbook-idf-$$" --network none --cpus 3 -u "$(id -u):$(id -g)" -e HOME=/tmp \
      -e IDF_COMPONENT_MANAGER=0 -v "$PWD/$OUT/$lab:/p" -w /p "$IMAGE" \
      sh -c "idf.py -B /tmp/build set-target esp32s3 >/dev/null && idf.py -B /tmp/build build" >"$OUT/$lab.log" 2>&1; then
    echo "ok    $lab"
  else
    echo "FALLA $lab (log: $OUT/$lab.log)"; grep -m3 "error:" "$OUT/$lab.log"; fail=1
  fi
done
exit $fail
