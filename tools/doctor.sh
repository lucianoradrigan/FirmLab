#!/bin/sh
# make doctor (Etapa 11.10): what this computer has, what will work and what is missing, with the
# fix. POSIX sh: Linux, macOS and Windows (WSL2). Changes nothing.
#
#   tools/doctor.sh            the report
#   tools/doctor.sh --backend  only the LLM backend `make web-ai` would pick (cpu unless a GPU
#                              path is ready: nvidia, amd), for the Makefile
set -u

os=$(uname -s 2>/dev/null || echo unknown)
arch=$(uname -m 2>/dev/null || echo unknown)
wsl=no
if [ "$os" = Linux ] && grep -qi microsoft /proc/version 2>/dev/null; then wsl=yes; fi

have() { command -v "$1" >/dev/null 2>&1; }

docker_ok=no
docker_info=""
if have docker && docker_info=$(docker info 2>/dev/null); then docker_ok=yes; fi

# The LLM backend: a GPU path only when it is ready to use, CPU otherwise.
detect_backend() {
  if [ "$docker_ok" = yes ] && printf '%s' "$docker_info" | grep -qi 'runtimes:.*nvidia'; then
    echo nvidia
  elif [ "$docker_ok" = yes ] && [ "$wsl" = yes ] && have nvidia-smi && nvidia-smi -L >/dev/null 2>&1; then
    # Docker Desktop on WSL2 exposes NVIDIA GPUs without a named runtime.
    echo nvidia
  elif [ "$os" = Linux ] && [ -e /dev/kfd ] && [ -d /dev/dri ]; then
    echo amd
  else
    echo cpu
  fi
}

if [ "${1:-}" = "--backend" ]; then
  detect_backend
  exit 0
fi

ok() { printf '  [ok]    %s\n' "$1"; }
warn() { printf '  [falta] %s\n' "$1"; [ -n "${2:-}" ] && printf '          → %s\n' "$2"; return 0; }
info() { printf '  [info]  %s\n' "$1"; }

echo "Embedded IA · make doctor"
echo
echo "Equipo"
case "$os" in
  Linux) [ "$wsl" = yes ] && info "Windows con WSL2 ($arch)" || info "Linux ($arch)" ;;
  Darwin) info "macOS ($arch)" ;;
  *) warn "sistema $os no probado" "usa Linux, macOS o Windows con WSL2" ;;
esac
case "$arch" in
  x86_64|amd64) ;;
  arm64|aarch64) info "arm64: las imágenes con versión arm64 corren nativas; las demás por emulación (más lentas), ver docs/portabilidad.md" ;;
  *) warn "arquitectura $arch no probada" ;;
esac

# Memory in MB.
mem=0
if [ -r /proc/meminfo ]; then
  mem=$(awk '/^MemTotal:/ {print int($2/1024)}' /proc/meminfo)
elif have sysctl; then
  mem=$(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1048576 ))
fi
if [ "$mem" -ge 16000 ]; then ok "memoria: $((mem / 1024)) GB"
elif [ "$mem" -ge 8000 ]; then warn "memoria: $((mem / 1024)) GB: alcanza para la web y los emuladores; el asistente local pide 16 GB" "usa un modelo más chico (ASSISTANT_MODEL=qwen3:4b) o LLM_BACKEND=native con un servidor en otro equipo"
else warn "memoria: ${mem} MB: poca para Docker" "8 GB como mínimo"; fi

# Free disk where the repo is, in GB (df -k is POSIX).
free=$(df -k . 2>/dev/null | awk 'NR==2 {print int($4/1048576)}')
if [ "${free:-0}" -ge 40 ]; then ok "disco libre: ${free} GB"
else warn "disco libre: ${free:-?} GB" "las imágenes, toolchains y modelos ocupan unos 40 GB"; fi

if [ "$wsl" = yes ]; then
  case "$(pwd)" in
    /mnt/*) warn "el repo está en el disco de Windows ($(pwd))" "clónalo dentro de WSL (~/...): /mnt/c es varias veces más lento y rompe permisos" ;;
    *) ok "el repo está dentro de WSL" ;;
  esac
fi

echo
echo "Docker"
if ! have docker; then
  warn "no hay Docker" "Linux: Docker Engine; Windows y macOS: Docker Desktop"
elif [ "$docker_ok" = no ]; then
  warn "Docker no responde" "inícialo (Docker Desktop) o agrega tu usuario al grupo docker (Linux)"
else
  ok "Docker $(docker version --format '{{.Server.Version}}' 2>/dev/null)"
  if docker compose version >/dev/null 2>&1; then ok "$(docker compose version --short 2>/dev/null | sed 's/^/compose /')"
  else warn "falta el plugin compose" "instala docker-compose-plugin"; fi
  sock=/var/run/docker.sock
  if [ -S "$sock" ]; then ok "socket $sock (el runner lanza ahí sus contenedores)"
  else warn "no está $sock" "Docker Desktop: activa 'Allow the default Docker socket to be used'"; fi
  if docker buildx version >/dev/null 2>&1; then ok "buildx (imágenes amd64/arm64)"
  else info "sin buildx: solo se construye para esta arquitectura"; fi
fi
have make && ok "make" || warn "no hay make" "Linux/WSL: apt install make; macOS: xcode-select --install"
have git && ok "git" || warn "no hay git"

echo
echo "GPU para el asistente (LLM_BACKEND)"
backend=$(detect_backend)
gpu=""
if have nvidia-smi && nvidia-smi -L >/dev/null 2>&1; then
  gpu=nvidia
  info "GPU NVIDIA: $(nvidia-smi --query-gpu=name,memory.total --format=csv,noheader 2>/dev/null | head -1)"
  if [ "$backend" = nvidia ]; then ok "Docker llega a la GPU NVIDIA: modo nvidia"
  else warn "Docker no tiene el runtime de NVIDIA" "Linux: instala nvidia-container-toolkit (sudo nvidia-ctk runtime configure --runtime=docker; reinicia Docker). Ver docs/asistente.md"; fi
fi
if [ "$os" = Linux ] && [ -e /dev/kfd ]; then gpu=amd; info "GPU AMD con ROCm (/dev/kfd): modo amd"; fi
if [ -z "$gpu" ] && [ "$os" = Linux ] && ls /dev/dri/renderD* >/dev/null 2>&1; then
  info "GPU con /dev/dri (Intel o AMD sin ROCm): prueba LLM_BACKEND=vulkan (experimental)"
fi
if [ "$os" = Darwin ] && [ "$arch" = arm64 ]; then
  info "Apple Silicon: Docker no llega a Metal. Para usar la GPU: Ollama nativo y LLM_BACKEND=native"
fi
echo "  → make web-ai usará LLM_BACKEND=$backend (cámbialo con make web-ai LLM_BACKEND=cpu|nvidia|amd|vulkan|native)"

echo
echo "Qué funciona aquí"
echo "  · la web, la teoría y la emulación del Arduino en el navegador: con Docker"
echo "  · compilar y emular ESP32/STM32 (runner): con Docker y su socket"
[ "$backend" = cpu ] && echo "  · el asistente: en CPU (lento: ver los tiempos en docs/asistente.md)" \
  || echo "  · el asistente: en GPU ($backend)"
