#!/bin/sh
# Pruebas en el computador de los bloques: el C portable (gcc, test "host-c") y los bloques
# Python (pytest), sin red, en las imágenes del proyecto. Uso: sh tools/blocks/host-tests.sh
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd)
RUN="docker run --rm --network none --cap-drop ALL --security-opt no-new-privileges -u $(id -u):$(id -g) -e HOME=/tmp -v $REPO:/repo:ro"
echo "== C en el computador (gcc)"
$RUN -w /repo ${BUILD_IMAGE:-firmlab/build-worker:dev} sh -c '
  set -e
  for t in packs/blocks/*/test/*.c; do
    b=${t%%/test/*}
    out=/tmp/$(basename "$b")-$(basename "$t" .c)
    gcc -std=c11 -Wall -Wextra -Werror -O1 -I"$b/include" -Ipacks/blocks/firmlab-i2c/include "$t" $(cat "$b/test/sources" 2>/dev/null | sed "s|^|$b/|") -o "$out" -lm
    (cd "$b" && "$out")
  done'
echo "== Python (pytest)"
$RUN -w /repo -e PYTHONDONTWRITEBYTECODE=1 ${RUNNER_IMAGE:-firmlab/runner:dev} python -I -m pytest -q -p no:cacheprovider packs/blocks
