#!/bin/sh
# make start (and install.sh from the source code): installs what is missing, starts FirmLab in the
# background and opens it. Run it again any day to open it; make stop turns it off.
#   WEB_PORT=5181 sh tools/start.sh     another port
#   FIRMLAB_NO_BROWSER=1                do not open the browser
set -eu
cd "$(dirname "$0")/.."
port=${WEB_PORT:-5180}
url="http://localhost:$port"
have() { command -v "$1" >/dev/null 2>&1; }

have make || { echo "Falta make / make is missing."; exit 1; }
have docker || { echo "Falta Docker / Docker is missing: https://docs.docker.com/get-docker/"; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker no responde: ábrelo, o agrega tu usuario al grupo docker / Docker is not answering."; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "Falta el plugin compose de Docker / the Docker compose plugin is missing."; exit 1; }

# The stamp is written when bootstrap ends: an install cut halfway is taken up again.
if [ ! -f .cache/bootstrap.ok ]; then
  echo "Primera vez: descargo lo necesario (unos 25 GB en disco; puede tardar más de media hora)."
  echo "First time: downloading what it needs (about 25 GB on disk; it can take over half an hour)."
  # Not the LaTeX image (10 GB): only who edits the handbooks needs it (make images).
  make bootstrap IMAGES_SKIP=firmlab/texlive:dev
fi

make up
echo "Abriendo FirmLab / Starting FirmLab…"
i=0
until curl -fsS -o /dev/null "$url/" 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -ge 180 ]; then
    echo "FirmLab no respondió en $url / FirmLab did not answer:"
    docker compose -f infra/compose.yaml logs --tail 20 web
    exit 1
  fi
  sleep 1
done
echo
echo "FirmLab: $url"
echo "Para apagarlo / to stop it: make stop"
[ -z "${FIRMLAB_NO_BROWSER:-}" ] || exit 0
if have open && [ "$(uname -s)" = Darwin ]; then open "$url"
elif have wslview; then wslview "$url" || true
elif have xdg-open && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then xdg-open "$url" >/dev/null 2>&1 || true
fi
