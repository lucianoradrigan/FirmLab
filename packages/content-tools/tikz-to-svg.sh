#!/usr/bin/env bash
# Compila a SVG los dibujos TikZ que extrae `content-tools prepare` (.cache/theory/<curso>/tikz/*.tex)
# y los deja en packs/courses/<curso>/theory/figures/. `make theory` lo corre en la imagen
# embedded-ia/texlive (pdflatex con tikz, tcolorbox y standalone, y pdftocairo): el host no necesita TeX. Solo compila los que faltan: el nombre
# es el hash del dibujo, así que un SVG existente corresponde exactamente a su fuente.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
command -v pdflatex >/dev/null && command -v pdftocairo >/dev/null || {
  echo "faltan pdflatex o pdftocairo: instala TeX Live y poppler-utils" >&2; exit 1; }

compile() {
  local tex=$1 out=$2 hash tmp
  hash=$(basename "$tex" .tex)
  [ -f "$out/$hash.svg" ] && return 0
  tmp=$(mktemp -d)
  cp "$tex" "$tmp/"
  if (cd "$tmp" && pdflatex -interaction=nonstopmode -halt-on-error "$hash.tex" >/dev/null 2>&1) \
      && pdftocairo -svg "$tmp/$hash.pdf" "$out/$hash.svg"; then
    rm -f "${tex%.tex}.log"
  else
    cp "$tmp/$hash.log" "${tex%.tex}.log" 2>/dev/null || true
    echo "TikZ no compiló: ${tex%.tex}.log" >&2
  fi
  rm -rf "$tmp"
}
export -f compile

for dir in "$root"/.cache/theory/*/; do
  id=$(basename "$dir")
  out="$root/packs/courses/$id/theory/figures"
  mkdir -p "$out"
  find "$dir/tikz" -name '*.tex' -print0 | xargs -0 -r -P "$(nproc)" -I{} bash -c 'compile "$1" "$2"' _ {} "$out"
  echo "$id: $(find "$out" -name '*.svg' | wc -l) SVG"
done
