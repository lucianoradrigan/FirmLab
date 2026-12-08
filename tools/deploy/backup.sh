#!/bin/sh
# make backup: guarda en un .tar.gz lo que vive SOLO en este servidor. Lo demás sale del repo (git)
# o se vuelve a bajar. El progreso de los alumnos no está aquí: vive en su navegador.
#   - .env.deploy (configuración y secretos) e infra/deploy/certs (certificados propios)
#   - .cache/deploy/caddy-data (certificados ACME y la CA interna)
#   - .cache/assistant (índice del asistente: 30 min de CPU rehacerlo)
#   - .cache/boards (las placas agregadas desde la web)
#   - con BACKUP_MODELS=1, .cache/ollama (modelos, ~7 GB)
set -eu
DIR=${BACKUP_DIR:-.cache/backups}
KEEP=${BACKUP_KEEP:-14}
mkdir -p "$DIR"
chmod 700 "$DIR"
stamp=$(date +%Y%m%d-%H%M%S)
out="$DIR/embedded-ia-$stamp.tar.gz"

set --
for p in .env.deploy infra/deploy/certs .cache/deploy/caddy-data .cache/assistant .cache/boards; do
  [ -e "$p" ] && set -- "$@" "$p"
done
[ "${BACKUP_MODELS:-0}" = 1 ] && [ -d .cache/ollama ] && set -- "$@" .cache/ollama
if [ "$#" -eq 0 ]; then echo "Nada que respaldar todavía."; exit 0; fi

# Se escribe a un temporal y se renombra: un respaldo a medias nunca parece completo.
umask 077
tar -czf "$out.part" --exclude='.cache/assistant/*.building' --exclude='.cache/backups' "$@"
tar -tzf "$out.part" > /dev/null
mv "$out.part" "$out"
( cd "$DIR" && sha256sum "$(basename "$out")" > "$(basename "$out").sha256" )
echo "Respaldo: $out ($(du -h "$out" | cut -f1)) con: $*"

# Rotación: quedan los últimos KEEP.
ls -1t "$DIR"/embedded-ia-*.tar.gz | tail -n +$((KEEP + 1)) | while read -r old; do
  rm -f "$old" "$old.sha256"
  echo "Borrado el respaldo antiguo $old"
done
