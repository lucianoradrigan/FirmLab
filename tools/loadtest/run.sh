#!/bin/sh
# Load test (Etapa 12.6): for a preset, how many students each feature serves before a student
# would notice (load.js thresholds). Starts the api and runner with the preset's limits on this
# machine, then raises the number of simulated students until a threshold fails.
#
#   sh tools/loadtest/run.sh small|medium|large [feature...]     (features: compile emulate tutor)
#
# Results in .cache/loadtest/<preset>-<feature>.json and a line per step in .cache/loadtest/results.tsv.
# Run it alone: it uses the whole machine, like the assistant's evaluation.
set -eu
preset=${1:?usage: run.sh small|medium|large [feature...]}
shift
features=${*:-compile emulate}
root=$(cd "$(dirname "$0")/../.." && pwd)
cd "$root"
export REPO_HOST="$root"
DOCKER_GID=$(stat -c %g /var/run/docker.sock 2>/dev/null || stat -f %g /var/run/docker.sock)
export DOCKER_GID
out="$root/.cache/loadtest"
mkdir -p "$out"
compose="docker compose -f infra/compose.yaml -f infra/presets/$preset.yaml"
profiles="--profile api --profile runner"
case "$features" in *tutor*) profiles="$profiles --profile ollama" ;; esac

$compose $profiles up -d api runner $(case "$features" in *tutor*) echo ollama ;; esac)
# At the end, api and runner go back to their normal configuration (without the preset).
trap 'docker compose -f infra/compose.yaml --profile api --profile runner up -d api runner >/dev/null 2>&1 || true' EXIT
for i in $(seq 60); do
  curl -sf http://127.0.0.1:${RUNNER_PORT:-8001}/api/runner/health >/dev/null && break
  sleep 2
done

ladder() {
  case "$1" in
    compile) echo "2 4 8 16 24 32 48" ;;
    emulate) echo "2 4 8 12 16 24" ;;
    tutor) echo "1 2 4 6 8 12" ;;
  esac
}

for feature in $features; do
  for vus in $(ladder "$feature"); do
    summary="$out/$preset-$feature-$vus.json"
    status=pass
    docker run --rm --network host -u "$(id -u):$(id -g)" -v "$root/tools/loadtest:/t:ro" -v "$out:/out" \
      "${K6_IMAGE:-grafana/k6:2.4.0}" run --quiet --summary-export "/out/$(basename "$summary")" \
      -e FEATURE="$feature" -e VUS="$vus" -e DURATION="${DURATION:-4m}" \
      -e RUNNER="http://127.0.0.1:${RUNNER_PORT:-8001}" -e API="http://127.0.0.1:${API_PORT:-8000}" \
      /t/load.js >"$out/$preset-$feature-$vus.log" 2>&1 || status=fail
    printf '%s\t%s\t%s\t%s\n' "$preset" "$feature" "$vus" "$status" | tee -a "$out/results.tsv"
    [ "$status" = pass ] || break
  done
done
