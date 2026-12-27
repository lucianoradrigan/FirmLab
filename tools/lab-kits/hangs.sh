#!/bin/sh
# Compila los programas del Uno que mueven potencia con un cuelgue a pedido (la letra H por el monitor) y deja sus
# .hex en packages/sim-core/fixtures/hangs: src/avr/hangs.test.ts comprueba que cada salida se apaga sola.
#   tools/lab-kits/hangs.sh [CARPETA_DE_FUENTES DESTINO]
set -eu
cd "$(dirname "$0")/../.."
from=${1:-}; to=${2:-packages/sim-core/fixtures/hangs}
mkdir -p .cache "$to"
work=$(mktemp -d .cache/lab-hangs.XXXXXX)
python3 -I - "$work" "$from" <<'PY'
import sys
from pathlib import Path
work, given = Path(sys.argv[1]), sys.argv[2]
for lab in ("SYS-01", "SYS-02", "SYS-04", "SYS-05", "SYS-06", "SYS-07", "SYS-09", "SYS-13"):
    path = Path(given) / f"{lab}.cpp" if given else Path(f"packs/firmware/arduino-uno-r3/labs/{lab}/src/main.cpp")
    source = path.read_text(encoding="utf-8")
    # The robot drives inside move(), not in loop(): it hangs there.
    at = "    next += 10;\n" if lab == "SYS-09" else "void loop() {\n"
    assert source.count(at) == 1, lab
    (work / f"{lab}.cpp").write_text(source.replace(at, at + "  if (Serial.peek() == 'H') for (;;) {}\n"), encoding="utf-8")
PY
docker run --rm --name "banco-hangs-$$" --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD:/repo" -w /tmp "${BUILD_WORKER_IMAGE:-firmlab/build-worker:dev}" sh -ec '
    cp -r /repo/packs/firmware/arduino-uno-r3 /tmp/w && cd /tmp/w && mkdir -p src
    for f in "/repo/'"$work"'"/*.cpp; do
      id=$(basename "$f" .cpp); cp "$f" src/main.cpp; pio run -s -e uno
      cp .pio/build/uno/firmware.hex "/repo/'"$to"'/$id.hex"; echo "ok $id"
    done'
