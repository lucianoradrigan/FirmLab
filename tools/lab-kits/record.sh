#!/bin/sh
# Corre record.py dentro de la imagen del runner, como `make runner-test` (compila y emula de verdad, sin red).
#   tools/lab-kits/record.sh guion.json salida.json     (rutas dentro del repositorio)
set -eu
R=$(cd "$(dirname "$0")/../.." && pwd)
exec docker run --rm --name "banco-lab-kits-$$" --network none -u "$(id -u):$(id -g)" --group-add "$(stat -c %g /var/run/docker.sock)" \
  -e HOME=/tmp -e PYTHONPATH=. -e FIRMLAB_REPO="$R" -e RUNNER_UID="$(id -u)" -e RUNNER_GID="$(id -g)" \
  -v "$R:$R" -v /var/run/docker.sock:/var/run/docker.sock -w "$R/apps/runner" \
  "${RUNNER_IMAGE:-firmlab/runner:dev}" python3 "$R/tools/lab-kits/record.py" "$R/$1" "$R/$2"
