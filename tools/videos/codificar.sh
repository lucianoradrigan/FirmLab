#!/bin/sh
# Etapa 28.1, Parte B: turns each recording of grabar.ts (.cache/videos/<id>/) into
#   docs/media/videos/<id>.mp4                 H.264, sin voz, subtítulos aparte (<id>.es.vtt, .en.vtt)
#   docs/media/videos/<id>.es-subtitulado.mp4  la misma, con el español grabado en la imagen
#   docs/media/videos/<id>.webp                la miniatura
#   docs/media/videos/v1-clip.webp             (solo V1) el fragmento animado del README
# Runs inside the ffmpeg image (make videos); from the repo root: tools/videos/codificar.sh [id …]
set -eu
crudo=.cache/videos
out=docs/media/videos
# CRF 30: the eight videos, plain and captioned, fit the 25 MB budget (tools/videos/README.md)
crf=${VIDEOS_CRF:-30}
# libass draws the captions with DejaVu Sans, a box behind for reading over any screen
style="FontName=DejaVu Sans,FontSize=12,PrimaryColour=&H00FFFFFF,OutlineColour=&H90000000,BackColour=&H90000000,BorderStyle=3,Outline=5,Shadow=0,MarginV=16"
x264="-c:v libx264 -preset veryfast -crf $crf -pix_fmt yuv420p -movflags +faststart -an"
# each argument is the start of an id (v1, v2-…); none means every recording
ids=$(for p in ${*:-v}; do for d in "$crudo/$p"*/; do [ -d "$d" ] && basename "$d"; done; done | grep '^v[0-9]-' | sort -u)
for id in $ids; do
  [ -f "$crudo/$id/frames.txt" ] || { echo "sin grabación: $id"; continue; }
  echo "== $id"
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$crudo/$id/frames.txt" -vf "fps=30" $x264 "$out/$id.mp4"
  ffmpeg -loglevel error -y -f concat -safe 0 -i "$crudo/$id/frames.txt" \
    -vf "fps=30,subtitles=$out/$id.es.vtt:force_style='$style'" $x264 "$out/$id.es-subtitulado.mp4"
  at=$(sed -n "s/.*\"$id\": *\([0-9.]*\).*/\1/p" "$crudo/portadas.json" 2>/dev/null || true)
  ffmpeg -loglevel error -y -ss "${at:-4}" -i "$out/$id.mp4" -frames:v 1 -vf "scale=640:-2" -c:v libwebp -quality 80 "$out/$id.webp"
  case "$id" in
    v1-*)
      # 6 s of the front page and the bench, small and looping, for the top of the README
      ffmpeg -loglevel error -y -ss "${VIDEOS_CLIP_DESDE:-2}" -t 6 -i "$out/$id.es-subtitulado.mp4" \
        -vf "fps=10,scale=640:-2:flags=lanczos" -c:v libwebp -loop 0 -quality 50 -compression_level 6 "$out/v1-clip.webp"
      ;;
  esac
done
ls -l "$out" | awk 'NR>1 {printf "%8.2f MB  %s\n", $5/1048576, $9}'
du -cb "$out"/*.mp4 2>/dev/null | tail -1 | awk '{printf "total de los MP4: %.2f MB\n", $1/1048576}'
