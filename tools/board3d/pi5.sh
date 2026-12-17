#!/usr/bin/env sh
# The Raspberry Pi 5's CAD model, end to end (tools/board3d/pi5_cad.py has the details):
#   tools/board3d/pi5.sh /path/to/folder-with/rpi-5b_with_graphics.step
# Works in that folder (outside the repository); writes packs/boards/raspberry-pi-5/models/board-cad.glb
# and the anchors in its board.json.
# Since Etapa 19 the installed model also has redesigned materials (made outside this repository,
# geometry unchanged): running this again brings back the plain converted materials.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
work=$(cd "$1" && pwd)
step=rpi-5b_with_graphics.step
sha=$(sha256sum "$work/$step" | cut -d' ' -f1)
cd "$work"
"$here/cad.sh" convert "$step" raw.glb 0.2 0.5
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$work:/work" -v "$repo:/repo:ro" -w /work \
  firmlab-local/cad:dev python3 -I /repo/tools/board3d/pi5_cad.py build raw.glb grouped.glb report.json "$sha"
# meshopt compression and quantisation; simplified within 0.05 % of each mesh (≈0.05 mm: the
# silkscreen stays legible), 950k → 370k triangles. gltfpack 1.1 matches three.js's decoder.
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/work/.npm -v "$work:/work" -w /work \
  node:24.23.0-bookworm npx -y gltfpack@1.1.0 -i grouped.glb -o packed.glb -cc -kn -ke -km -si 0.35 -se 0.0005
python3 "$here/pi5_cad.py" stamp packed.glb report.json
python3 "$here/pi5_cad.py" install report.json
cp report.json "$repo/packs/boards/raspberry-pi-5/models/board-cad.report.json"
