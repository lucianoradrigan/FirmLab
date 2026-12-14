#!/usr/bin/env sh
# The home page's board pictures, taken from each board's 3D model in the guide itself:
#   tools/board3d/renders.sh [http://localhost:5180] [board ids…]   (the dev server or make web must be running)
# With board ids, only those pictures are taken and written.
# Writes apps/web/src/assets/board-renders/<id>.webp. No sudo; the Playwright image stays local.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../.." && pwd)
url=${1:-http://localhost:5180}
[ $# -gt 0 ] && shift
rm -rf "$repo/.cache/renders"
mkdir -p "$repo/.cache/renders"
docker run --rm --network host -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/repo" \
  mcr.microsoft.com/playwright:v1.65.2-noble sh -c \
  "mkdir -p /tmp/pw && cd /tmp/pw && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@1.65.2 && node /repo/tools/board3d/renders.mjs '$url' /repo/.cache/renders $*"
python3 "$here/renders.py" "$repo/.cache/renders"
