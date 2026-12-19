#!/usr/bin/env sh
# The clone's viewer light: scripts/clon-luz.sh actual | propuesta
# "propuesta" applies entregas/visor-iluminacion.patch (R.7); "actual" takes it out. Vite reloads.
set -eu
repo=$(cd "$(dirname "$0")/.." && pwd)
cd "$repo/vendor/firmlab"
if git apply --check -R "$repo/entregas/visor-iluminacion.patch" 2>/dev/null; then on=1; else on=0; fi
case $1 in
  propuesta) [ $on = 1 ] || git apply "$repo/entregas/visor-iluminacion.patch" ;;
  actual) [ $on = 0 ] || git apply -R "$repo/entregas/visor-iluminacion.patch" ;;
  *) echo "uso: clon-luz.sh actual|propuesta"; exit 2 ;;
esac
echo "clon: luz $1"
