#!/usr/bin/env sh
# Run tools/board3d/step2glb.py in the CAD image: cad.sh <inspect|convert|both> <args…>
# Paths must be under the current directory (mounted as /work). No sudo; the image stays local.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
docker build -q -t embedded-ia-local/cad:dev -f "$here/cad.Dockerfile" "$here" >/dev/null
exec docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD:/work" -v "$here:/tools:ro" -w /work \
  embedded-ia-local/cad:dev python3 -I /tools/step2glb.py "$@"
