#!/bin/sh
# make deploy-config: crea .env.deploy desde el ejemplo (con un secreto de sesión nuevo) y revisa
# que la configuración tenga sentido antes de levantar nada. No cambia lo que ya está escrito.
set -eu
ENV_FILE=${1:-.env.deploy}

if [ ! -f "$ENV_FILE" ]; then
  secret=$(head -c 24 /dev/urandom | base64 | tr '+/' '-_')
  sed "s|^AUTH_COOKIE_SECRET=.*|AUTH_COOKIE_SECRET=$secret|" .env.deploy.example > "$ENV_FILE"
  chmod 600 "$ENV_FILE"
  echo "Creado $ENV_FILE (solo lo lee tu usuario). Edítalo y vuelve a correr make deploy-config."
  exit 1
fi

# Lee el archivo como datos, sin ejecutarlo.
get() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
SITE_ADDRESS=$(get SITE_ADDRESS); PUBLIC_URL=$(get PUBLIC_URL); TLS_MODE=$(get TLS_MODE)
AUTH=$(get AUTH); ASSISTANT=$(get ASSISTANT)

problems=0
fail() { echo "  ✗ $1"; problems=$((problems + 1)); }
ok() { echo "  ✓ $1"; }

echo "Revisando $ENV_FILE:"
[ -n "$SITE_ADDRESS" ] && ok "SITE_ADDRESS=$SITE_ADDRESS" || fail "falta SITE_ADDRESS"
case "$PUBLIC_URL" in https://*|http://*) ok "PUBLIC_URL=$PUBLIC_URL" ;; *) fail "PUBLIC_URL debe empezar por https:// (o http:// con TLS_MODE=off)" ;; esac
case "$TLS_MODE" in
  acme) [ -n "$(get ACME_EMAIL)" ] && ok "TLS automático (ACME)" || fail "TLS_MODE=acme necesita ACME_EMAIL" ;;
  internal) ok "TLS con la CA interna de Caddy (make deploy-ca para instalarla en los navegadores)" ;;
  files)
    cert=infra/deploy/certs/$(get TLS_CERT_FILE); key=infra/deploy/certs/$(get TLS_KEY_FILE)
    [ -f "$cert" ] && [ -f "$key" ] && ok "TLS con $cert" || fail "TLS_MODE=files necesita $cert y $key" ;;
  off)
    case "$SITE_ADDRESS" in http://*) ok "sin TLS (detrás de otro proxy)" ;; *) fail "TLS_MODE=off necesita SITE_ADDRESS=http://…" ;; esac ;;
  *) fail "TLS_MODE debe ser acme, internal, files u off" ;;
esac
case "$AUTH" in
  none) ok "sin login: cualquiera que llegue a la URL entra" ;;
  oidc)
    for v in OIDC_ISSUER_URL OIDC_CLIENT_ID OIDC_CLIENT_SECRET AUTH_COOKIE_SECRET; do
      [ -n "$(get $v)" ] || fail "AUTH=oidc necesita $v"
    done
    len=$(printf %s "$(get AUTH_COOKIE_SECRET)" | wc -c)
    case $len in 16|24|32) ;; *) fail "AUTH_COOKIE_SECRET debe tener 16, 24 o 32 caracteres (tiene $len)" ;; esac
    [ "$problems" -eq 0 ] && ok "login OIDC con $(get OIDC_ISSUER_URL), dominios $(get AUTH_EMAIL_DOMAINS)" ;;
  *) fail "AUTH debe ser none u oidc" ;;
esac
EDITORS=$(get BOARDS_EDITORS)
case "$EDITORS" in
  off) ok "nadie agrega placas desde la web (BOARDS_EDITORS=off)" ;;
  "") fail "falta BOARDS_EDITORS (sin él, el API queda abierto como en desarrollo): off, open o grupos" ;;
  open) [ "$AUTH" = oidc ] && ok "cualquiera con login agrega placas (BOARDS_EDITORS=open)" || fail "BOARDS_EDITORS=open sin login deja a cualquiera agregar placas: usa off, o AUTH=oidc con grupos" ;;
  *) [ "$AUTH" = oidc ] && ok "agregan placas los grupos: $EDITORS" || fail "BOARDS_EDITORS con grupos necesita AUTH=oidc" ;;
esac
case "$ASSISTANT" in
  on)
    [ -f .cache/assistant/index.sqlite ] && ok "asistente con índice" || fail "ASSISTANT=on necesita make assistant-models y make assistant-index" ;;
  off|"") ok "asistente apagado" ;;
  *) fail "ASSISTANT debe ser on u off" ;;
esac
case "$(get LAPTOP_CLIENTS)" in
  on) [ "$AUTH" = none ] && ok "acepta guías de notebooks (LAPTOP_CLIENTS=on)" || fail "LAPTOP_CLIENTS=on necesita AUTH=none (la cookie del login no viaja desde otro sitio)" ;;
  off|"") ok "solo la guía de este servidor (LAPTOP_CLIENTS=off)" ;;
  *) fail "LAPTOP_CLIENTS debe ser on u off" ;;
esac
case "$(get DEPLOY_PRESET)" in
  small|medium|large) ok "preset $(get DEPLOY_PRESET) (infra/presets; make deploy-doctor revisa el equipo)" ;;
  none|"") ok "sin preset: cupos de $ENV_FILE" ;;
  *) fail "DEPLOY_PRESET debe ser small, medium, large o none" ;;
esac
[ -f apps/web/dist/index.html ] && ok "web compilada (apps/web/dist)" || fail "falta la web compilada: make deploy-build"

if [ "$problems" -gt 0 ]; then
  echo "$problems problema(s). Corrige $ENV_FILE y vuelve a intentarlo."
  exit 1
fi
