#!/bin/sh
# Prepares PhD Radrigan's drawing (Etapa 13.10): split into groups, optimize with svgo and check
# that it still renders like the original. Runs in Docker (no global installs); the original
# comes from git, so running it twice gives the same file.
#
#   sh tools/avatar/build.sh            # writes apps/web/src/assets/assistant/dr-siete.svg
set -eu
cd "$(dirname "$0")/../.."
ROOT=$(pwd)
OUT=apps/web/src/assets/assistant/dr-siete.svg
WORK=.cache/avatar
mkdir -p "$WORK"
# The drawing as it was before this tool (the commit that last had the six original groups).
git show 93ea4e5:"$OUT" > "$WORK/original.svg"
python3 -I tools/avatar/split_avatar.py "$WORK/original.svg" "$WORK/split.svg"
IMAGE=mcr.microsoft.com/playwright:v1.65.2-noble
docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/repo/.cache/avatar/npm \
  -v "$ROOT:/repo" -w /repo/tools/avatar "$IMAGE" sh -c '
    npm ci --no-audit --no-fund --silent &&
    npx svgo --config svgo.config.mjs -i /repo/.cache/avatar/split.svg -o /repo/.cache/avatar/optimized.svg &&
    node compare.mjs /repo/.cache/avatar/original.svg /repo/.cache/avatar/optimized.svg'
cp "$WORK/optimized.svg" "$OUT"
printf 'before %s bytes (%s gzip), after %s bytes (%s gzip)\n' \
  "$(wc -c < "$WORK/original.svg")" "$(gzip -9c "$WORK/original.svg" | wc -c)" \
  "$(wc -c < "$OUT")" "$(gzip -9c "$OUT" | wc -c)"
