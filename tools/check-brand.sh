#!/bin/sh
# Etapa 13.1: the platform is FirmLab. Fails if a tracked text file still says "Embedded IA" in
# any form (embedded-ia, embedded_ia, EMBEDDED_IA…) and is not in tools/brand/exceptions.txt.
set -eu
cd "$(dirname "$0")/.."
list=tools/brand/exceptions.txt
bad=0
for f in $(git grep --untracked -I -l -i -E 'embedded[-_ ]?ia' -- . 2>/dev/null || true); do
  ok=0
  # Each pattern is the first word of a line that is not a comment.
  for p in $(sed -e 's/#.*//' "$list"); do
    # shellcheck disable=SC2254
    case "$f" in $p) ok=1; break ;; esac
  done
  if [ "$ok" = 0 ]; then
    git grep -n -I -i -E 'embedded[-_ ]?ia' -- "$f" | head -5
    bad=1
  fi
done
if [ "$bad" = 1 ]; then
  echo "check-brand: the old name is still there. Rename it to FirmLab, or add the file to $list with the reason." >&2
  exit 1
fi
echo "check-brand: ok"
