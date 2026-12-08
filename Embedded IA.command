#!/bin/sh
# macOS: double-click in Finder opens Terminal and runs install.sh (first time) and start.
cd "$(dirname "$0")" && exec sh install.sh "$@"
