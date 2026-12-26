#!/bin/sh
# Línea P, P6: compila los programas del Uno con su falla escondida (packs/lab-kits/SYS-*.json) y deja sus .hex en
# packages/sim-core/fixtures/kits. Después: UPDATE_KITS=1 en las pruebas de sim-core escribe lo que hace cada uno.
set -eu
cd "$(dirname "$0")/../.."
work=$(mktemp -d .cache/lab-kits.XXXXXX)
python3 -I - "$work" <<'PY'
import json, sys
from pathlib import Path
for kit in sorted(Path("packs/lab-kits").glob("SYS-*.json")):
    fault = json.loads(kit.read_text(encoding="utf-8"))["fault"]
    source = Path(fault["file"]).read_text(encoding="utf-8")
    assert source.count(fault["find"]) == 1, kit
    (Path(sys.argv[1]) / f"{kit.stem}.cpp").write_text(source.replace(fault["find"], fault["change"]), encoding="utf-8")
PY
docker run --rm --name "banco-kits-$$" --network none -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD:/repo" -w /tmp "${BUILD_WORKER_IMAGE:-firmlab/build-worker:dev}" sh -ec '
    cp -r /repo/packs/firmware/arduino-uno-r3 /tmp/w && cd /tmp/w && mkdir -p src
    for f in "/repo/'"$work"'"/*.cpp; do
      id=$(basename "$f" .cpp); cp "$f" src/main.cpp; pio run -s -e uno
      cp .pio/build/uno/firmware.hex "/repo/packages/sim-core/fixtures/kits/$id.hex"; echo "ok $id"
    done'
