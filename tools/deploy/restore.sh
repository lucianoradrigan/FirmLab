#!/bin/sh
# make restore FILE=…: vuelve a poner un respaldo de make backup en su lugar. Comprueba la suma
# antes de tocar nada; los archivos actuales que coincidan se reemplazan. Con el proxy detenido.
set -eu
FILE=${1:?uso: make restore FILE=<respaldo.tar.gz>}
[ -f "$FILE" ] || { echo "No existe $FILE"; exit 1; }
if [ -f "$FILE.sha256" ]; then
  ( cd "$(dirname "$FILE")" && sha256sum -c "$(basename "$FILE").sha256" )
else
  echo "Aviso: no hay $FILE.sha256; se restaura sin verificar la suma."
fi
echo "Contenido:"
tar -tzf "$FILE" | cut -d/ -f1-3 | sort -u | sed 's/^/  /'
if tar -tzf "$FILE" | grep -qE '^/|(^|/)\.\.(/|$)'; then
  echo "El respaldo tiene rutas fuera del repo; no se restaura."
  exit 1
fi
tar -xzf "$FILE"
[ -f .env.deploy ] && chmod 600 .env.deploy
echo "Restaurado. Levanta de nuevo con make deploy-up."
