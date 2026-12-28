#!/bin/sh
# `make guia`: the user guide's PDF (docs/guia-de-uso.pdf). Takes the screenshots of a running
# platform (GUIA_URL) in the Playwright image and prints the PDF with Chrome. GUIA_CAPTURAS=no
# reuses the ones in .cache/guia; names as arguments retake only those.
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
pw=${VIDEOS_PW_IMAGE:-mcr.microsoft.com/playwright:v1.65.2-noble}
url=${GUIA_URL:-http://127.0.0.1:5180}
user="$(id -u):$(id -g)"
if [ "${GUIA_CAPTURAS:-si}" != no ]; then
  curl -fsS -o /dev/null "$url/" || { echo "La plataforma no responde en $url: levántala (make up) o define GUIA_URL."; exit 1; }
  if [ ! -d tools/videos/node_modules/playwright-core ]; then
    docker run --rm -u "$user" -e HOME=/tmp -v "$root/tools/videos:/v" -w /v "$pw" npm ci --no-audit --no-fund --loglevel=error
  fi
  docker run --rm --name "${GUIA_NAME:-firmlab-guia}" --network host -u "$user" -e HOME=/tmp -e GUIA_URL="$url" \
    -v "$root:/repo" -w /repo "$pw" node tools/guia/capturas.mjs "$@"
fi
python3 tools/guia/armar.py "${CHROME:-google-chrome}"
