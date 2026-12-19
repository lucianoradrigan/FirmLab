#!/usr/bin/env sh
# scripts/capturar.sh <out dir under the repo> <board ids,…> [themes] [views] [fps|nofps]
# The viewer must be running on 127.0.0.1:5293 (README). Playwright 1.65.2, as FirmLab's renders.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
docker run --rm --name banco-modelos-pw-$$ --cpus 2 --network host -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$repo:/w" \
  mcr.microsoft.com/playwright:v1.65.2-noble sh -c \
  "mkdir -p /tmp/pw && cd /tmp/pw && npm init -y >/dev/null && npm i --silent --no-audit --no-fund playwright@1.65.2 && node /w/scripts/capturar.mjs http://127.0.0.1:5293 /w/$1 $2 ${3:-light,dark} ${4:-iso,frontal,chip,abajo} ${5:-fps}"
