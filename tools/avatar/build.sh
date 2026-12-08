#!/bin/sh
# Prepares PhD Radrigan's drawing for the web (Etapa 14.1) from the owner's file and checks it:
# layers as WebP, the SVG without its <style>, equality at rest and no holes when the hands move.
# Runs in Docker (no global installs).
#
#   sh tools/avatar/build.sh      # writes apps/web/src/assets/assistant/phd-radrigan*
set -eu
cd "$(dirname "$0")/../.."
ROOT=$(pwd)
SOURCE=tools/avatar/source/phd-radrigan.svg
OUT=apps/web/src/assets/assistant
WORK=.cache/avatar
mkdir -p "$WORK"
IMAGE=mcr.microsoft.com/playwright:v1.65.2-noble
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/repo/.cache/avatar/npm \
  -v "$ROOT:/repo" -w /repo/tools/avatar "$IMAGE" sh -c "
    npm ci --no-audit --no-fund --silent &&
    node prepare.mjs /repo/$SOURCE /repo/$OUT /repo/$WORK &&
    node compare.mjs /repo/$SOURCE /repo/$OUT /repo/$WORK /repo/apps/web/src/features/assistant/avatar-limits.json"
total=0
for f in "$OUT"/phd-radrigan*; do
  size=$(wc -c < "$f")
  total=$((total + size))
done
printf 'source %s bytes; web drawing %s bytes in all (%s)\n' "$(wc -c < "$SOURCE")" "$total" "$(ls "$OUT" | grep phd-radrigan | tr '\n' ' ')"
