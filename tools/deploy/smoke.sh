#!/bin/sh
# make deploy-check: prueba la guía desplegada desde fuera, a través del proxy, como un navegador.
#   tools/deploy/smoke.sh <PUBLIC_URL> [on|off asistente] [none|oidc]
# Con la CA interna, curl no la conoce: se acepta el certificado (-k) y se avisa.
set -u
URL=${1:?falta la URL pública}
ASSISTANT=${2:-off}
AUTH=${3:-none}
CURL="curl -sS -k --max-time 30"
failures=0
check() { # nombre, esperado, obtenido
  if [ "$2" = "$3" ]; then echo "  ✓ $1"; else echo "  ✗ $1: esperaba $2, llegó $3"; failures=$((failures + 1)); fi
}
code() { $CURL -o /dev/null -w '%{http_code}' "$@"; }
header() { $CURL -o /dev/null -D - "$1" | tr -d '\r' | sed -n "s/^$2: //Ip" | head -n 1; }

echo "Probando $URL"
# Recién levantado, Caddy puede tardar unos segundos en tener su certificado.
# Recién levantados, el API y el runner tardan unos segundos más (el proxy responde 502).
for _ in $(seq 90); do
  [ "$(code "$URL/" 2>/dev/null)" != 000 ] && [ "$(code "$URL/api/health" 2>/dev/null)" != 502 ] \
    && [ "$(code "$URL/api/runner/health" 2>/dev/null)" != 502 ] && break
  sleep 1
done
if [ "$AUTH" = oidc ]; then
  # Sin sesión, todo (página y API) lleva al login.
  check "sin sesión, la guía pide login" 302 "$(code "$URL/")"
  check "sin sesión, el API pide login" 302 "$(code "$URL/api/health")"
  case "$($CURL -o /dev/null -w '%{redirect_url}' "$URL/")" in
    */oauth2/sign_in*|*/oauth2/start*) echo "  ✓ redirige a /oauth2/sign_in" ;;
    *) echo "  ✗ no redirige al login"; failures=$((failures + 1)) ;;
  esac
  echo "$failures fallo(s) (con login no se prueba más sin una sesión; make deploy-test-auth la abre)."
  exit "$failures"
fi

check "la guía (index.html)" 200 "$(code "$URL/")"
check "index.html sin caché" "no-cache" "$(header "$URL/" Cache-Control)"
asset=$($CURL "$URL/" | sed -n 's/.*src="\.\/\(assets\/index-[^"]*\.js\)".*/\1/p' | head -n 1)
check "el JS principal, con caché inmutable" "public, max-age=31536000, immutable" "$(header "$URL/$asset" Cache-Control)"
check "el service worker" 200 "$(code "$URL/sw.js")"
check "CSP presente" yes "$([ -n "$(header "$URL/" Content-Security-Policy)" ] && echo yes || echo no)"
check "HSTS presente" yes "$([ -n "$(header "$URL/" Strict-Transport-Security)" ] && echo yes || echo no)"
check "API (KiCad)" 200 "$(code "$URL/api/health")"
check "documentación del API oculta" 404 "$(code "$URL/api/docs")"
# ok:true = el runner llega al Docker del host y tiene todas las imágenes de compilar y emular.
check "runner con Docker e imágenes" true "$($CURL "$URL/api/runner/health" | sed -n 's/^{"ok":\(true\|false\).*/\1/p')"
check "catálogo de labs del runner" 200 "$(code "$URL/api/build/labs")"
check "documentación del runner oculta" 404 "$(code "$URL/api/runner/docs")"
# El WebSocket del emulador: el proxy debe aceptar el Upgrade (101).
ws=$($CURL -o /dev/null -w '%{http_code}' --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: ZW1iZWRkZWQtaWEtdGVzdA==' --max-time 3 "$URL/api/emulate" 2>/dev/null)
check "WebSocket del emulador" 101 "$ws"
if [ "$ASSISTANT" = on ]; then
  enabled=$($CURL "$URL/api/assistant/health" | sed -n 's/.*"enabled":\(true\|false\).*/\1/p')
  check "asistente habilitado" true "$enabled"
fi
case "$URL" in
  https://*)
    if curl -sS --max-time 10 -o /dev/null "$URL/" 2>/dev/null; then echo "  ✓ certificado válido para este equipo"
    else echo "  ! el certificado no es de confianza para este equipo (normal con TLS_MODE=internal: make deploy-ca)"; fi ;;
esac
echo "$failures fallo(s)."
exit "$failures"
