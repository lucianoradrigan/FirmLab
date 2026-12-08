#!/bin/sh
# Capturas deterministas de las vistas principales, para comprobar "sin cambio visible".
# Uso: tools/visual-snapshots.sh <dir de salida>     (requiere apps/web/dist: `make build`)
#      tools/visual-snapshots.sh --compare <dir A> <dir B>
# Sirve dist/ en un puerto local y usa Chrome headless con movimiento reducido.
set -eu
if [ "${1:-}" = "--compare" ]; then
  a="$2"; b="$3"; fail=0
  for f in "$a"/*.png; do
    n=$(basename "$f")
    px=$(compare -metric AE "$f" "$b/$n" null: 2>&1 || true)
    echo "$px  $n"
    [ "$px" = "0" ] || fail=1
  done
  exit "$fail"
fi
out="$1"; mkdir -p "$out"
root=$(cd "$(dirname "$0")/.." && pwd)
port=5199
python3 -I -m http.server "$port" --bind 127.0.0.1 -d "$root/apps/web/dist" >/dev/null 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null' EXIT
sleep 1
profile=$(mktemp -d)
for route in "" "lessons/02" "lessons/R3" "lessons/02/code" "datasheet" "datasheet/pins" "datasheet/blocks" "datasheet/blocks/uart" "datasheet/inside" "parts" "settings"; do
  for width in 1280 390; do
    name="$(echo "${route:-home}" | tr / _)-$width.png"
    timeout 90 google-chrome --headless=new --disable-gpu --no-sandbox --hide-scrollbars \
      --force-prefers-reduced-motion --user-data-dir="$profile" --window-size="$width,2400" \
      --virtual-time-budget=10000 --screenshot="$out/$name" "http://127.0.0.1:$port/#/$route" \
      >/dev/null 2>&1
  done
done
rm -rf "$profile"
ls "$out" | wc -l
