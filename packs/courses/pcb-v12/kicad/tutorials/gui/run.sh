#!/bin/sh
# KiCad 10's real windows for the visual tutorials: a virtual screen (Xvfb, from the Playwright
# image) shared with the KiCad image through its socket. No network, no ports, nothing installed.
#
#   gui/run.sh <tutorial> [shot…]     pictures in .cache/tutorial-shots/<tutorial>/
#
# Needs the states written by build.py (.cache/tutorial-states). See gui/README.md.
set -eu
root=$(cd "$(dirname "$0")/../../../../../.." && pwd)
tutorial=$1; shift
kit=packs/courses/pcb-v12/kicad/tutorials
states=$root/.cache/tutorial-states/$tutorial
[ "$tutorial" != handbook ] || states=$root/.cache/tutorial-states # its figures come from all of them
out=$root/.cache/tutorial-shots/$tutorial
[ -d "$states" ] || { echo "no states for $tutorial: run build.py first" >&2; exit 1; }
mkdir -p "$out"
name=banco-tutorial-$$
trap 'docker rm -f "$name-screen" "$name-kicad" >/dev/null 2>&1 || true; docker volume rm "$name" >/dev/null 2>&1 || true' EXIT INT TERM
docker volume create "$name" >/dev/null
docker run -d --name "$name-screen" --network none -v "$name:/tmp/.X11-unix" --entrypoint Xvfb \
  "${XVFB_IMAGE:-mcr.microsoft.com/playwright:v1.65.2-noble}" :77 -screen 0 1600x1000x24 -ac -nolisten tcp >/dev/null
timeout "${SHOTS_TIMEOUT:-600}" docker run --name "$name-kicad" --network none -u "$(id -u):$(id -g)" -e HOME=/tmp/kicad -e DISPLAY=:77 \
  -e PYTHONDONTWRITEBYTECODE=1 -v "$name:/tmp/.X11-unix" -v "$root/$kit:/kit:ro" -v "$states:/states:ro" -v "$out:/out" -w /kit/gui \
  --entrypoint python3 firmlab/kicad-worker:dev app.py "/kit/$tutorial/shots.py" "$@" 2>&1 | grep -vE 'Gtk-|GLib|^$'
