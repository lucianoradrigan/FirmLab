#!/bin/sh
# make deploy-test-auth: prueba el login institucional de punta a punta en este equipo, con un
# proveedor OIDC falso (mock-oauth2-server) en lugar del de la universidad:
#   1. sin sesión, la guía y el API redirigen al login;
#   2. el flujo OIDC completo (proxy -> oauth2-proxy -> proveedor -> callback) abre una sesión;
#   3. con la sesión, la guía, el API y el runner responden;
#   4. un correo de un dominio no admitido no entra.
# Usa su propio .env (en .cache/deploy) y los puertos 8443/8080. Reemplaza un momento el proxy
# desplegado (si lo hay) y al terminar lo vuelve a poner con make deploy-up. Correr vía make.
set -eu
ENV=.cache/deploy/test-auth.env
JAR=.cache/deploy/test-auth.cookies
URL=https://localhost:8443
mkdir -p .cache/deploy/caddy-data .cache/deploy/caddy-config
write_env() { # dominios de correo admitidos
  cat > "$ENV" <<CONF
SITE_ADDRESS=localhost
PUBLIC_URL=$URL
TLS_MODE=internal
HTTP_PORT=8080
HTTPS_PORT=8443
BIND_ADDRESS=127.0.0.1
AUTH=oidc
OIDC_CLIENT_ID=embedded-ia
OIDC_CLIENT_SECRET=secreto-de-prueba
OIDC_ISSUER_URL=http://mock-oidc:8080/default
OIDC_SKIP_DISCOVERY=true
OIDC_LOGIN_URL=http://localhost:9090/default/authorize
OIDC_REDEEM_URL=http://mock-oidc:8080/default/token
OIDC_JWKS_URL=http://mock-oidc:8080/default/jwks
AUTH_EMAIL_DOMAINS=$1
AUTH_REDIRECT_DOMAINS=localhost:8443
AUTH_COOKIE_SECRET=$(head -c 24 /dev/urandom | base64 | tr '+/' '-_')
RESTART=no
CONF
}
COMPOSE="docker compose -f infra/compose.yaml --env-file $ENV --profile deploy --profile auth --profile auth-test"
failures=0
# Sigue las redirecciones una por una (curl -L se corta al saltar entre HTTPS y HTTP).
follow() { # url, jar -> "código url_final"
  u=$1
  for _ in 1 2 3 4 5 6 7 8; do
    r=$(curl -sS -k --max-time 30 -c "$2" -b "$2" -o /dev/null -w '%{http_code} %{redirect_url}' "$u")
    next=${r#* }
    [ -z "$next" ] && { echo "${r%% *} $u"; return; }
    case "$next" in /*) next="$URL$next" ;; esac
    u=$next
  done
  echo "demasiadas-redirecciones $u"
}
check() { if [ "$2" = "$3" ]; then echo "  ✓ $1"; else echo "  ✗ $1: esperaba $2, llegó $3"; failures=$((failures + 1)); fi; }
code() { curl -sS -k --max-time 30 -o /dev/null -w '%{http_code}' "$@"; }
wait_up() {
  for _ in $(seq 60); do
    [ "$(code "$URL/" 2>/dev/null)" = 302 ] \
      && [ "$(code http://localhost:9090/default/.well-known/openid-configuration 2>/dev/null)" = 200 ] && return 0
    sleep 1
  done
  echo "el proxy o el proveedor de prueba no respondieron"; exit 1
}

deployed=$(docker ps -q --filter label=com.docker.compose.service=proxy --filter label=com.docker.compose.project=embedded-ia)
# El API y el runner deben estar arriba (los del despliegue o los de make web).
docker compose -f infra/compose.yaml --profile deploy up -d --no-recreate api runner >/dev/null 2>&1

echo "1-3. Dominio admitido (universidad.test)"
write_env universidad.test
$COMPOSE up -d --no-deps --force-recreate proxy oauth2-proxy mock-oidc >/dev/null 2>&1
wait_up
check "sin sesión, la guía redirige al login" 302 "$(code "$URL/")"
check "sin sesión, el API también" 302 "$(code "$URL/api/health")"
rm -f "$JAR"
final=$(follow "$URL/?desde=login" "$JAR")
check "el flujo OIDC vuelve a la página pedida" "200 $URL/?desde=login" "$final"
check "con sesión: la guía" 200 "$(code -b "$JAR" "$URL/")"
check "con sesión: el API" 200 "$(code -b "$JAR" "$URL/api/health")"
check "con sesión: el runner" 200 "$(code -b "$JAR" "$URL/api/runner/health")"
ws=$(curl -sS -k -b "$JAR" -o /dev/null -w '%{http_code}' --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: ZW1iZWRkZWQtaWEtdGVzdA==' --max-time 3 "$URL/api/emulate" 2>/dev/null || true)
check "con sesión: el WebSocket del emulador" 101 "$ws"
check "sin sesión, el WebSocket no pasa" 302 "$(curl -sS -k -o /dev/null -w '%{http_code}' --http1.1 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H 'Sec-WebSocket-Key: ZW1iZWRkZWQtaWEtdGVzdA==' --max-time 3 "$URL/api/emulate" 2>/dev/null || true)"
check "cookie de sesión segura y HttpOnly" yes "$(grep -q '#HttpOnly_localhost.*TRUE.*_embedded_ia' "$JAR" && echo yes || echo no)"
check "cerrar sesión" 302 "$(code -b "$JAR" -c "$JAR" "$URL/oauth2/sign_out")"
check "tras cerrar sesión, vuelve a pedir login" 302 "$(code -b "$JAR" "$URL/")"

echo "4. Dominio no admitido (solo otra.test)"
write_env otra.test
$COMPOSE up -d --no-deps --force-recreate oauth2-proxy >/dev/null 2>&1
wait_up
rm -f "$JAR"
denied=$(follow "$URL/" "$JAR")
check "un correo de otro dominio no entra" 403 "${denied%% *}"
check "y no queda sesión" 302 "$(code -b "$JAR" "$URL/api/health")"

$COMPOSE stop proxy oauth2-proxy mock-oidc >/dev/null 2>&1
$COMPOSE rm -f proxy oauth2-proxy mock-oidc >/dev/null 2>&1
rm -f "$JAR"
if [ -n "$deployed" ] && [ -f .env.deploy ]; then
  echo "Volviendo a poner el proxy desplegado…"
  make --no-print-directory deploy-up > /dev/null 2>&1 || echo "  ! make deploy-up falló; revísalo"
fi
echo "$failures fallo(s)."
exit "$failures"
