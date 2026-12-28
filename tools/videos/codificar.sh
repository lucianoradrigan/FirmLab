#!/bin/sh
# Etapa 28.1, Parte B: turns each recording of grabar.ts (.cache/videos/<id>/) into
#   docs/media/videos/<id>.mp4      H.264 with the narrating voice (AAC, mono); captions apart
#                                   (<id>.en.vtt, <id>.es.vtt)
#   docs/media/videos/<id>.webp     the still
#   docs/media/videos/v1-clip.webp  (V1 only) the README's animated clip
# Runs inside the ffmpeg image (make videos); from the repo root: tools/videos/codificar.sh [id …]
set -eu
crudo=.cache/videos
out=${VIDEOS_SALIDA:-docs/media/videos}  # somewhere else for a copy in high quality (YouTube)
# 1080p, CRF 33 with the slow preset: text stays sharp (tools/videos/README.md, size)
crf=${VIDEOS_CRF:-33}
x264="-c:v libx264 -preset slow -crf $crf -pix_fmt yuv420p -movflags +faststart"
# each argument is the start of an id (v1, v2-…); none means every recording
ids=$(for p in ${*:-v}; do for d in "$crudo/$p"*/; do [ -d "$d" ] && basename "$d"; done; done | grep '^v[0-9]-' | sort -u)
for id in $ids; do
  [ -f "$crudo/$id/frames.txt" ] || { echo "sin grabación: $id"; continue; }
  echo "== $id"
  # the voice: each line (voz.txt: start in seconds, then its WAV) delayed to its moment and mixed,
  # then brought to a steady loudness
  set --
  mix=""
  graph=""
  n=0
  while read -r start file; do
    [ -n "$file" ] || continue
    n=$((n + 1))
    set -- "$@" -i "$crudo/voz/$file"
    ms=$(awk -v s="$start" 'BEGIN { printf "%d", s * 1000 }')
    graph="$graph[$n:a]adelay=$ms:all=1[a$n];"
    mix="$mix[a$n]"
  done < "$crudo/$id/voz.txt"
  if [ "$n" -gt 0 ]; then
    graph="$graph${mix}amix=inputs=$n:normalize=0:dropout_transition=0,loudnorm=I=-16:TP=-1.5:LRA=11[voz]"
    ffmpeg -loglevel error -y -f concat -safe 0 -i "$crudo/$id/frames.txt" "$@" \
      -filter_complex "[0:v]crop=1920:1080:0:0,fps=30[v];$graph" -map "[v]" -map "[voz]" \
      $x264 -c:a aac -b:a 96k -ac 1 -ar 24000 "$out/$id.mp4"
  else
    ffmpeg -loglevel error -y -f concat -safe 0 -i "$crudo/$id/frames.txt" -vf "crop=1920:1080:0:0,fps=30" $x264 -an "$out/$id.mp4"
  fi
  at=$(sed -n "s/.*\"$id\": *\([0-9.]*\).*/\1/p" "$crudo/portadas.json" 2>/dev/null || true)
  ffmpeg -loglevel error -y -ss "${at:-4}" -i "$out/$id.mp4" -frames:v 1 -vf "scale=640:-2" -c:v libwebp -quality 80 "$out/$id.webp"
  case "$id" in
    v1-*)
      # 6 s of the overview (the motor, braked), small and looping, for the top of the README
      ffmpeg -loglevel error -y -ss "${VIDEOS_CLIP_DESDE:-86}" -t 6 -i "$out/$id.mp4" -an \
        -vf "fps=10,scale=640:-2:flags=lanczos" -c:v libwebp -loop 0 -quality 50 -compression_level 6 "$out/v1-clip.webp"
      ;;
  esac
done
ls -l "$out" | awk 'NR>1 {printf "%8.2f MB  %s\n", $5/1048576, $9}'
du -cb "$out"/*.mp4 2>/dev/null | tail -1 | awk '{printf "total de los MP4: %.2f MB\n", $1/1048576}'
