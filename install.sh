#!/bin/sh
# FirmLab on Linux and macOS: install (first time) and start. Double-click it, or run
#   sh install.sh [lite|standard|full]
# It only calls the launcher in bin/ (firmlab help lists everything it does).
set -eu
cd "$(dirname "$0")"
os=$(uname -s | tr '[:upper:]' '[:lower:]')
case "$(uname -m)" in
  x86_64|amd64) arch=amd64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) echo "Unsupported processor: $(uname -m)"; exit 1 ;;
esac
bin="bin/firmlab-$os-$arch"
if [ ! -x "$bin" ]; then
  echo "Missing $bin: download the release archive (it includes the launcher)."
  exit 1
fi
# Installed before the rename (.embedded-ia/): update moves it to FirmLab, keeping profile and port.
if [ ! -f .firmlab/state.json ] && [ -f .embedded-ia/state.json ]; then "$bin" update; fi
if [ ! -f .firmlab/state.json ]; then
  "$bin" doctor
  if [ $# -gt 0 ]; then "$bin" install --profile "$1"; else "$bin" install; fi
fi
exec "$bin" start
