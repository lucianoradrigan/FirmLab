#!/bin/sh
# make deploy-doctor (Etapa 12.6): does this machine fit the server preset chosen in .env.deploy
# (DEPLOY_PRESET: small, medium, large; infra/presets)? CPUs, memory, free disk, Docker and, for
# large, the GPU reaching Docker. Then the configuration check of make deploy-config. Changes nothing.
set -eu
ENV_FILE=${1:-.env.deploy}
[ -f "$ENV_FILE" ] || { echo "No hay $ENV_FILE: make deploy-config lo crea."; exit 1; }
get() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1; }
preset=$(get DEPLOY_PRESET); preset=${preset:-none}
assistant=$(get ASSISTANT)

problems=0
fail() { echo "  ✗ $1"; problems=$((problems + 1)); }
warn() { echo "  ! $1"; }
ok() { echo "  ✓ $1"; }

# What each preset expects (docs/servidor.md has the measured capacity of each).
case "$preset" in
  small) need_cpu=4; need_mem=8; need_gpu=no ;;
  medium) need_cpu=8; need_mem=16; need_gpu=no ;;
  large) need_cpu=16; need_mem=32; need_gpu=yes ;;
  none) need_cpu=4; need_mem=8; need_gpu=no ;;
  *) echo "DEPLOY_PRESET=$preset: debe ser small, medium, large o none."; exit 1 ;;
esac
need_disk=40

cpus=$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc)
mem_kb=$(sed -n 's/^MemTotal: *\([0-9]*\) kB/\1/p' /proc/meminfo 2>/dev/null || echo 0)
mem=$(( (mem_kb + 524288) / 1048576 ))
disk=$(df -Pk . | awk 'NR==2 { print int($4 / 1048576) }')

echo "Equipo para el preset $preset:"
[ "$cpus" -ge "$need_cpu" ] && ok "$cpus CPU (pide $need_cpu)" || fail "$cpus CPU: el preset $preset pide $need_cpu"
# Memory: a VM sold as 8 GB reports a little less.
[ $((mem + 1)) -ge "$need_mem" ] && ok "$mem GB de memoria (pide $need_mem)" || fail "$mem GB de memoria: el preset $preset pide $need_mem"
[ "$disk" -ge "$need_disk" ] && ok "$disk GB libres (pide $need_disk: imágenes, cachés, modelos)" || fail "$disk GB libres: hacen falta $need_disk"
if docker version --format '{{.Server.Version}}' >/dev/null 2>&1; then
  ok "Docker $(docker version --format '{{.Server.Version}}')"
else
  fail "Docker no responde (¿instalado, y tu usuario en el grupo docker?)"
fi
if [ "$need_gpu" = yes ]; then
  if docker info --format '{{json .Runtimes}}' 2>/dev/null | grep -q nvidia; then
    ok "Docker llega a la GPU NVIDIA (nvidia-container-toolkit)"
  else
    fail "el preset large usa la GPU: instala nvidia-container-toolkit y LLM_BACKEND=nvidia"
  fi
fi
case "$preset:$assistant" in
  small:on) warn "el preset small no reserva memoria para el asistente: con ASSISTANT=on usa medium o large" ;;
  medium:on) warn "asistente en CPU: una respuesta a la vez; el resto espera en la fila (docs/servidor.md)" ;;
esac
[ "$preset" = none ] && warn "sin preset: los cupos salen de $ENV_FILE; revisa la tabla de capacidad en docs/servidor.md"

echo
sh tools/deploy/config.sh "$ENV_FILE" || problems=$((problems + 1))
if [ "$problems" -gt 0 ]; then
  echo "Este equipo o la configuración no alcanzan para el preset $preset."
  exit 1
fi
echo "Listo para make deploy-up con el preset $preset."
