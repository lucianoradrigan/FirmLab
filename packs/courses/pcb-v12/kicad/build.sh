#!/bin/sh
# Regenerates the reference projects and what the web guide shows of them (make kicad-ref).
# Runs in embedded-ia/kicad-worker (KiCad 10). Everything under */views/ is generated.
set -eu
python3 generate.py
python3 tutorials/states.py
for p in devkitc-shield devkitc-shield-drc-error; do
  v=$p/views; rm -rf "$v"; mkdir -p "$v"
  kicad-cli sch erc --format json --severity-all -o "$v/erc.json" "$p/$p.kicad_sch" >/dev/null
  kicad-cli pcb drc --format json --severity-all --schematic-parity -o "$v/drc.json" "$p/$p.kicad_pcb" >/dev/null
  kicad-cli sch export svg -e -n -o "$v/sch" "$p/$p.kicad_sch" >/dev/null && mv "$v/sch/$p.svg" "$v/schematic.svg" && rmdir "$v/sch"
  kicad-cli pcb export svg --mode-single --page-size-mode 2 --exclude-drawing-sheet --subtract-soldermask \
    -l F.Cu,F.Mask,F.Silkscreen,Edge.Cuts -o "$v/top.svg" "$p/$p.kicad_pcb" >/dev/null
  kicad-cli pcb export svg --mode-single --page-size-mode 2 --exclude-drawing-sheet --subtract-soldermask --mirror \
    -l B.Cu,B.Mask,B.Silkscreen,Edge.Cuts -o "$v/bottom.svg" "$p/$p.kicad_pcb" >/dev/null
  # The project itself, ready to open in KiCad.
  python3 - "$p" <<'PY'
import sys, zipfile, pathlib
p = sys.argv[1]
with zipfile.ZipFile(f"{p}/views/{p}.zip", "w", zipfile.ZIP_DEFLATED) as z:
    for ext in ("kicad_pro", "kicad_sch", "kicad_pcb"):
        z.write(f"{p}/{p}.{ext}", f"{p}/{p}.{ext}")
PY
done
# The 3D board, components included (KiCad's models: CC-BY-SA 4.0 with the design exception).
kicad-cli pcb export glb --subst-models --include-tracks --include-pads --include-silkscreen --include-soldermask \
  -f -o devkitc-shield/views/board.glb devkitc-shield/devkitc-shield.kicad_pcb >/dev/null
python3 - <<'PY'
import json
for p, want in (("devkitc-shield", 0), ("devkitc-shield-drc-error", None)):
    erc = sum(len(s["violations"]) for s in json.load(open(f"{p}/views/erc.json"))["sheets"])
    d = json.load(open(f"{p}/views/drc.json"))
    drc = len(d["violations"]) + len(d["unconnected_items"]) + len(d["schematic_parity"])
    kinds = sorted({v["type"] for v in d["violations"]})
    print(f"{p}: ERC {erc}, DRC {drc} {kinds}")
PY
