#!/bin/sh
# Etapa 23: compila los ejemplos por pieza (packs/firmware/parts/<pieza>/<framework>/) y los
# labs-proyecto (packs/firmware/projects/<LAB>/<framework>/) en Docker, sin red.
#
#   tools/parts/build.sh                     # todo
#   tools/parts/build.sh parts servo         # una pieza, todos sus frameworks
#   tools/parts/build.sh projects OBJ-01 arduino-avr
#   FIXTURES=1 tools/parts/build.sh          # además copia cada .hex del Uno a
#                                            # packages/sim-core/fixtures/parts/<id>.hex
#
# Cada framework compila en el proyecto PlatformIO de su pack: arduino-avr en el del Uno,
# esp32-arduino en el de la Etapa 22 (-e devkitc1), stm32-arduino en el de la NUCLEO.
# rpi-python se revisa con py_compile. Los paquetes salen de .cache/platformio (make bootstrap).
set -u
cd "$(dirname "$0")/../.."
REPO=$PWD
IMAGE=${BUILD_IMAGE:-firmlab/build-worker:dev}
FIXTURES=${FIXTURES:-0}
fail=0

pio_of() {  # framework → pack del proyecto PlatformIO y entorno
  case $1 in
    arduino-avr) echo "arduino-uno-r3 uno" ;;
    esp32-arduino) echo "esp32-arduino devkitc1" ;;
    stm32-arduino) echo "nucleo-g474re-arduino nucleo_g474re" ;;
    *) echo "" ;;
  esac
}

build_one() {  # build_one <root> <id> <framework>
  root=$1 id=$2 fw=$3
  src=packs/firmware/$root/$id/$fw
  job=.cache/parts/$root/$id-$fw
  # Sin carpeta, nada que compilar (y docker -v crearía una vacía, de root).
  [ -d "$src" ] || { echo "--    $root $id $fw (sin ejemplo)"; return; }
  if [ "$fw" = rpi-python ]; then
    if docker run --rm --name "banco-parts-py-$$" --network none -u "$(id -u):$(id -g)" -v "$REPO/$src:/p:ro" \
        python:3.13.18-slim-bookworm python3 -I -X pycache_prefix=/tmp/pyc -m py_compile /p/main.py; then
      echo "ok    $root $id $fw"
    else
      echo "FALLA $root $id $fw"; fail=1
    fi
    return
  fi
  set -- $(pio_of "$fw")
  [ $# -eq 2 ] || { echo "??    $root $id $fw (framework sin proyecto)"; return; }
  pack=$1 env=$2
  rm -rf "$job"; mkdir -p "$job/src"
  cp "packs/firmware/$pack/platformio.ini" "$job/"
  [ -d "packs/firmware/$pack/include" ] && cp -r "packs/firmware/$pack/include" "$job/"
  cp "$src"/* "$job/src/"
  start=$(date +%s)
  if docker run --rm --name "banco-parts-$$" --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \
      -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
      -v "$REPO/.cache/platformio:/repo/.cache/platformio" -v "$REPO/$job:/job" -w /job \
      "$IMAGE" pio run -e "$env" >"$job/build.log" 2>&1; then
    warn=$(grep -c "warning:" "$job/build.log" || true)
    echo "ok    $root $id $fw ($(( $(date +%s) - start )) s, avisos: $warn)"
    if [ "$FIXTURES" = 1 ] && [ "$fw" = arduino-avr ]; then
      mkdir -p packages/sim-core/fixtures/parts
      cp "$job/.pio/build/uno/firmware.hex" "packages/sim-core/fixtures/parts/$id.hex"
    fi
  else
    echo "FALLA $root $id $fw (log: $job/build.log)"; grep -m5 "error" "$job/build.log"; fail=1
  fi
}

roots=${1:-"parts projects tools"}
for root in $roots; do
  [ -d "packs/firmware/$root" ] || continue
  for id in ${2:-$(cd "packs/firmware/$root" && ls -d */ 2>/dev/null | tr -d /)}; do
    for fw in ${3:-$(cd "packs/firmware/$root/$id" && ls -d */ 2>/dev/null | tr -d /)}; do
      build_one "$root" "$id" "$fw"
    done
  done
done
exit $fail
