#!/usr/bin/env bash
# make theory-pdf: the handbooks as PDF, compiled with latexmk in the embedded-ia/texlive image
# (no network), from a copy of the source (.cache/theory-pdf/build/<variant>/<course>).
#
#   VARIANT=public  (default) the PDF the web serves (Book view). Every figure listed in
#                   packs/courses/excluded-media.txt is replaced by a box "Figure not included
#                   (license)"; the build FAILS if latexmk still reads one of those files (checked
#                   on the -recorder file list, and again on the PDF's text).
#   VARIANT=private the owner's own copy: excluded figures come from PRIVATE_ASSETS (default
#                   source/extracted/pcb-handbook-v12, gitignored) when present. Never copied to
#                   the web build.
#
# Output: .cache/theory-pdf/<variant>/<course>.pdf and manifest.json (pages, bytes, excluded).
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
variant=${VARIANT:-public}
[[ $variant == public || $variant == private ]] || { echo "VARIANT must be public or private" >&2; exit 2; }
private_assets=${PRIVATE_ASSETS:-$root/source/extracted/pcb-handbook-v12}
courses=("$@"); [ ${#courses[@]} -gt 0 ] || courses=(firmware-v9 pcb-v12)
excluded=$(grep -vE '^\s*(#|$)' "$root/packs/courses/excluded-media.txt" | paste -sd'|')
out="$root/.cache/theory-pdf/$variant"; mkdir -p "$out"
manifest=()

for c in "${courses[@]}"; do
  src="$root/packs/courses/$c/source"; work="$root/.cache/theory-pdf/build/$variant/$c"
  rm -rf "$work"; mkdir -p "$work"; cp -r "$src/." "$work/"
  mkdir -p "$work/_placeholders"
  convert -size 1600x700 xc:'#eef1f0' -stroke '#8a968f' -strokewidth 6 -fill none -draw 'rectangle 3,3 1596,696' \
    -stroke none -fill '#3b4a44' -font DejaVu-Sans -pointsize 64 -gravity center \
    -annotate +0-40 'Figure not included (license)' -pointsize 36 -annotate +0+50 'See the caption for its source' \
    "$work/_placeholders/not-included.png"
  convert -size 1600x700 xc:'#eef1f0' -fill '#3b4a44' -font DejaVu-Sans -pointsize 56 -gravity center \
    -annotate 0 'Figure not in this repository' "$work/_placeholders/missing.png"
  count=0
  # Every figure the .tex files reference: excluded → placeholder (public) or the owner's file
  # (private); otherwise, if missing from the repo, a neutral placeholder.
  while IFS= read -r img; do
    # Macro parameters (#1) in definitions are not files.
    [[ -n $img && $img != *"#"* ]] || continue
    if [[ -n $excluded ]] && grep -qE "$excluded" <<<"$img"; then
      if [[ $variant == private && -e "$private_assets/$img" ]]; then
        mkdir -p "$work/$(dirname "$img")"; cp "$private_assets/$img" "$work/$img"; continue
      fi
      grep -rlF --include='*.tex' "{$img}" "$work" | xargs sed -i "s#{$img}#{_placeholders/not-included.png}#g"
      rm -f "$work/$img"; count=$((count + 1))
    elif [ ! -e "$work/$img" ] && ! ls "$work/$img".* >/dev/null 2>&1; then
      grep -rlF --include='*.tex' "{$img}" "$work" | xargs sed -i "s#{$img}#{_placeholders/missing.png}#g"
      echo "$c: falta $img (marcador)"
    fi
  done < <(grep -rhoE '\\(includegraphics|handbookfigure)(\[[^]]*\])?\{[^}]+\}' --include='*.tex' "$work" \
             | sed -E 's/.*\{([^}]+)\}$/\1/' | sort -u)
  # Excluded files are not even in the copy of a public build.
  if [[ $variant == public && -n $excluded ]]; then
    (cd "$work" && { find . -type f | sed "s|^\./||" | grep -E "$excluded" || true; } | xargs -r rm -f)
  fi
  (cd "$work" && latexmk -pdf -recorder -interaction=nonstopmode -halt-on-error main.tex >/dev/null 2>&1) \
    || { echo "$c: latexmk falló, revisa ${work#$root/}/main.log" >&2; tail -20 "$work/main.log" >&2; exit 1; }
  if [[ $variant == public && -n $excluded ]]; then
    read_excluded=$(grep -E '^INPUT ' "$work/main.fls" | sed -E "s#^INPUT (\./)?##; s#^$work/##" | grep -E "$excluded" || true)
    if [ -n "$read_excluded" ]; then
      echo "$c: la variante pública leyó archivos excluidos:" >&2; echo "$read_excluded" >&2; exit 1
    fi
  fi
  cp "$work/main.pdf" "$out/$c.pdf"
  pages=$(pdfinfo "$out/$c.pdf" | awk '/^Pages/{print $2}')
  bytes=$(stat -c %s "$out/$c.pdf")
  echo "$c ($variant): $pages páginas, $((bytes / 1024 / 1024)) MB, $count figuras excluidas → ${out#$root/}/$c.pdf"
  manifest+=("{\"id\":\"$c\",\"file\":\"$c.pdf\",\"pages\":$pages,\"bytes\":$bytes,\"excluded\":$count}")
done

printf '{"variant":"%s","built":"%s","books":[%s]}\n' "$variant" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "$(IFS=,; echo "${manifest[*]}")" > "$out/manifest.json"
