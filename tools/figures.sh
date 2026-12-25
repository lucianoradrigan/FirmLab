#!/bin/sh
# make figures: escribe la tabla «Cifras» de docs/avance.md. Cuenta las pruebas sin correrlas y pesa
# apps/web/dist si existe; el resto lo cuenta apps/web/src/app/figures.test.ts con el contenido de la web.
set -eu
cd "$(dirname "$0")/.."
RUN="docker compose -f infra/compose.yaml run --rm --no-deps -T"
python_tests() { # las líneas «tests/test_x.py: 12» de --collect-only
  $RUN "$1" python3 -m pytest --collect-only -q 2>/dev/null | awk -F': ' '/^tests\/.*: [0-9]+$/ {n += $2} END {if (!n) exit 1; print n}'
}
# Cada cuenta en su contenedor, a la vez.
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
python_tests api >"$OUT/api" &
python_tests runner >"$OUT/runner" &
for p in packages/pack-schema packages/sim-core packages/content-tools apps/web; do
  $RUN -w "/repo/$p" web sh -c 'npx vitest list --no-static-parse --json=/tmp/figures.json >/dev/null && node -p "require(\"/tmp/figures.json\").length"' >"$OUT/$(basename $p)" 2>/dev/null &
done
wait
n() { grep -xE '[0-9]+' "$OUT/$1" || { echo "figures: no se pudieron contar las pruebas de $1" >&2; exit 1; }; }
# Una por línea: con varias en la misma, `set -e` solo ve si falló la última.
SCHEMA=$(n pack-schema)
SIM=$(n sim-core)
TOOLS=$(n content-tools)
WEB=$(n web)
API=$(n api)
RUNNER=$(n runner)
BUILD=""
[ -d apps/web/dist ] && BUILD="$(find apps/web/dist -type f -exec cat {} + | wc -c | awk '{printf "%.0f MB", $1 / 1e6}') (\`apps/web/dist\`, con Pyodide y NumPy)"
TESTS="\`make check\`: pack-schema $SCHEMA, sim-core $SIM, content-tools $TOOLS, web $WEB; \`make api-test\`: $API; \`make runner-test\`: $RUNNER"
$RUN -e UPDATE_FIGURES=1 -e FIGURES_TESTS="$TESTS" -e FIGURES_BUILD="$BUILD" web sh -c 'cd apps/web && npx vitest run src/app/figures.test.ts' >/dev/null
sed -n '/^<!-- cifras/,/^<!-- \/cifras/p' docs/avance.md
