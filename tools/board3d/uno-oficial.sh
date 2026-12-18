#!/usr/bin/env sh
# Etapa 25.2: the Arduino UNO R3's 3D model from Arduino's official design files.
#
#   tools/board3d/uno-oficial.sh <A000066-cad-files.zip> <work dir outside the repo>
#
# The zip is the "CAD files" download of docs.arduino.cc/hardware/uno-rev3 (the Eagle board and
# schematic of UNO-TH_Rev3e, CC BY-SA 4.0); its SHA-256 is checked. Steps, all in Docker:
#   1. kicad-cli pcb import (KiCad 10) → uno_kicad.py fix (layers) → uno_kicad.py place (a 3D model
#      of KiCad's official library on every footprint; the USB-B from usb_b.py);
#   2. kicad-cli pcb export step, with pads, solder mask and silkscreen;
#   3. uno_step.py: component instances named "<model>:<REF>", inspect.json and raw.glb (step2glb.py);
#   4. step_board.py anchors and place (uno-callouts.json), gltfpack 1.1.0, step_board.py stamp.
# Result: <work>/board.glb (materials still KiCad's; the workshop redoes them) and anchors.json.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
zip=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
work=$2
SHA=532b306cb153846eafc0ca9fe991d7a4dfa0c52dcefafa2efeaebf4b845ec820
echo "$SHA  $zip" | sha256sum -c -
mkdir -p "$work"
work=$(cd "$work" && pwd)
rm -rf "$work/src" && mkdir "$work/src"
(cd "$work/src" && unzip -q -j "$zip" 'A000066-cad-files/UNO-TH_Rev3e.brd' 'A000066-cad-files/License.txt')
cp "$here/uno_kicad.py" "$here/usb_b.py" "$work/"
u="$(id -u):$(id -g)"
docker build -q -t firmlab-local/cad:dev -f "$here/cad.Dockerfile" "$here" >/dev/null
cad() { docker run --rm --network none -u "$u" -e HOME=/tmp -v "$work:/w" -v "$here:/tools:ro" -w /w firmlab-local/cad:dev python3 -I "$@"; }
kicad() { docker run --rm --network none -u "$u" -e HOME=/tmp -v "$work:/w" -w /w kicad/kicad:10.0.8-full sh -c "$1" 2>&1 | grep -v pgm_base || true; }
cad /tools/usb_b.py /w/usb_b.step >/dev/null 2>&1
kicad 'kicad-cli pcb import --format eagle -o imported.kicad_pcb src/UNO-TH_Rev3e.brd >/dev/null &&
  python3 uno_kicad.py fix imported.kicad_pcb fixed.kicad_pcb &&
  python3 uno_kicad.py place fixed.kicad_pcb uno.kicad_pcb report.json /w/usb_b.step &&
  kicad-cli pcb export step -f --include-pads --include-silkscreen --include-soldermask -o uno.step uno.kicad_pcb >/dev/null'
test -s "$work/uno.step"
cad /tools/uno_step.py /w/uno.step /w/inspect.json /w/raw.glb
cp "$here/uno-callouts.json" "$work/callouts.json"
python3 -I "$here/step_board.py" anchors "$work/inspect.json" "$work/callouts.json" "$work/anchors.json" --board PCB
python3 -I "$here/step_board.py" place "$work/raw.glb" "$work/inspect.json" "$work/placed.glb" --board PCB \
  --callouts "$work/callouts.json" --anchors "$work/anchors.json"
# gltfpack 1.1.0, as pi5.sh (three.js's decoder); SI is the simplification ratio (default: none).
docker run --rm -u "$u" -e HOME=/tmp -v "$work:/w" -w /w node:24.14.0-slim \
  npx -y gltfpack@1.1.0 -i placed.glb -o board.glb -cc -kn -ke -km -si "${SI:-1}" -se 0.0005
python3 -I "$here/step_board.py" stamp "$work/board.glb" "$work/inspect.json" --board PCB \
  --copyright "Arduino UNO R3 (UNO-TH_Rev3e) by Arduino, CC BY-SA 4.0; 3D parts: KiCad library, CC BY-SA 4.0 with its design exception; USB-B: FirmLab"
