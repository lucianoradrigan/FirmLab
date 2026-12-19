#!/bin/sh
# Etapa 28.1, Parte B: `make videos [VIDEOS="v1 v2"]`. Records in the Playwright image (Chromium,
# the same version as playwright-core) and encodes in an ffmpeg image, both with Docker; nothing is
# installed on the machine. The platform must be running (VIDEOS_URL, default the local install).
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
pw=${VIDEOS_PW_IMAGE:-mcr.microsoft.com/playwright:v1.65.2-noble}
ff=${VIDEOS_FFMPEG_IMAGE:-jrottenberg/ffmpeg:6.1-ubuntu}
name=${VIDEOS_NAME:-firmlab-videos}
url=${VIDEOS_URL:-http://127.0.0.1:5180}
user="$(id -u):$(id -g)"
curl -fsS -o /dev/null "$url/" || { echo "La plataforma no responde en $url: levántala (make up) o define VIDEOS_URL."; exit 1; }
if [ ! -d "$root/tools/videos/node_modules/playwright-core" ]; then
  docker run --rm --name "$name-npm" -u "$user" -e HOME=/tmp -v "$root/tools/videos:/v" -w /v "$pw" \
    npm ci --no-audit --no-fund --loglevel=error
fi
docker run --rm --name "$name-pw" --network host --cpus "${VIDEOS_CPUS:-4}" -u "$user" -e HOME=/tmp \
  -e VIDEOS_URL="$url" -e VIDEOS_DEBUG="${VIDEOS_DEBUG:-}" -v "$root:/repo" -w /repo "$pw" node tools/videos/grabar.ts "$@"
docker run --rm --name "$name-ffmpeg" -u "$user" -e FONTCONFIG_FILE=/repo/tools/videos/fonts.conf -e VIDEOS_CRF -e VIDEOS_CLIP_DESDE -v "$root:/repo" -w /repo --entrypoint sh "$ff" \
  tools/videos/codificar.sh "$@"
