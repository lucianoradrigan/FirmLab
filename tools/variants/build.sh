#!/bin/sh
# Compila las variantes de framework (Etapa 22) en el contenedor build-worker, sin red.
# Etapa 23: también el pack del Uno, con los labs-proyecto OBJ-0x (el mismo main.cpp en los tres).
#
#   tools/variants/build.sh                      # todas: cada lab de cada pack, en cada entorno
#   tools/variants/build.sh esp32-arduino ESPA-04 im_v2
#
# Cada pack de packs/firmware/<pack>/ con labs/<ID>/src/main.cpp es un proyecto PlatformIO: el
# script arma una copia en .cache/variants/<pack>/<ID>-<env>/ (platformio.ini, include/, el
# main.cpp y los archivos de bloques que pida labs/<ID>/lab.json) y corre `pio run -e <env>`.
# Los paquetes salen de .cache/platformio (make bootstrap): sin red, como el runner.
set -eu
cd "$(dirname "$0")/../.."
REPO=$PWD
IMAGE=${BUILD_IMAGE:-firmlab/build-worker:dev}
PACKS="arduino-uno-r3 esp32-arduino nucleo-g474re-arduino"

envs_of() {  # los entornos [env:x] de un platformio.ini
  sed -n 's/^\[env:\([A-Za-z0-9_-]*\)\]$/\1/p' "$1"
}

stage() {  # stage <pack> <lab> <env>: arma la copia y devuelve su carpeta
  pack=$1 lab=$2 env=$3
  src=packs/firmware/$pack
  job=.cache/variants/$pack/$lab-$env
  rm -rf "$job"
  mkdir -p "$job/src"
  cp "$src/platformio.ini" "$job/"
  [ -d "$src/include" ] && cp -r "$src/include" "$job/"
  [ -d "$src/lib" ] && cp -r "$src/lib" "$job/"   # Etapa 24: Servo y Keypad del Uno
  cp "$src/labs/$lab/src/"* "$job/src/"
  if [ -f "$src/labs/$lab/lab.json" ]; then
    python3 -I - "$src/labs/$lab/lab.json" "$job/src" <<'PY'
import json, shutil, sys
from pathlib import Path
meta = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
for block, files in meta.get("blockFiles", {}).items():
    for f in files:
        shutil.copy2(Path("packs/blocks") / block / f, Path(sys.argv[2]) / Path(f).name)
PY
  fi
  echo "$job"
}

build() {  # build <pack> <lab> <env>
  job=$(stage "$1" "$2" "$3")
  start=$(date +%s)
  if docker run --rm --name "banco-variant-$1-$2-$3" --network none \
      -u "$(id -u):$(id -g)" -e HOME=/tmp \
      -e PLATFORMIO_CORE_DIR=/repo/.cache/platformio -e PLATFORMIO_SETTING_ENABLE_TELEMETRY=no \
      -v "$REPO/.cache/platformio:/repo/.cache/platformio" -v "$REPO/$job:/job" -w /job \
      "$IMAGE" pio run -e "$3" >"$job/build.log" 2>&1; then
    echo "ok    $1 $2 $3 ($(( $(date +%s) - start )) s) $(grep -o 'Flash: .*' "$job/build.log" | tail -1)"
  else
    echo "FALLA $1 $2 $3 (log: $job/build.log)"; tail -15 "$job/build.log"; return 1
  fi
}

if [ $# -ge 1 ]; then
  pack=$1
  labs=${2:-$(ls "packs/firmware/$pack/labs")}
  for lab in $labs; do
    for env in ${3:-$(envs_of "packs/firmware/$pack/platformio.ini")}; do build "$pack" "$lab" "$env"; done
  done
  exit 0
fi
fail=0
for pack in $PACKS; do
  [ -d "packs/firmware/$pack" ] || continue
  for lab in $(ls "packs/firmware/$pack/labs"); do
    for env in $(envs_of "packs/firmware/$pack/platformio.ini"); do build "$pack" "$lab" "$env" || fail=1; done
  done
done
exit $fail
