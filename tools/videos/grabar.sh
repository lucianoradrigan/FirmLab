#!/bin/sh
# Etapa 28.1, Parte B: `make videos [VIDEOS="v1 v2"]`. Records in the Playwright image (Chromium,
# the same version as playwright-core) and encodes in an ffmpeg image, both with Docker; nothing is
# installed on the machine. The platform must be running (VIDEOS_URL, default the local install).
# The narrating voice runs in its own image (tools/videos/voz, built the first time); its weights
# download once into VIDEOS_VOZ_MODELOS (default .cache/kokoro).
set -eu
root=$(cd "$(dirname "$0")/../.." && pwd)
pw=${VIDEOS_PW_IMAGE:-mcr.microsoft.com/playwright:v1.65.2-noble}
ff=${VIDEOS_FFMPEG_IMAGE:-jrottenberg/ffmpeg:6.1-ubuntu}
name=${VIDEOS_NAME:-firmlab-videos}
url=${VIDEOS_URL:-http://127.0.0.1:5180}
user="$(id -u):$(id -g)"
voz_port=${VIDEOS_VOZ_PORT:-8390}
modelos=${VIDEOS_VOZ_MODELOS:-$root/.cache/kokoro}
curl -fsS -o /dev/null "$url/" || { echo "La plataforma no responde en $url: levántala (make up) o define VIDEOS_URL."; exit 1; }
if [ ! -d "$root/tools/videos/node_modules/playwright-core" ]; then
  docker run --rm --name "$name-npm" -u "$user" -e HOME=/tmp -v "$root/tools/videos:/v" -w /v "$pw" \
    npm ci --no-audit --no-fund --loglevel=error
fi
# the voice: a local server for the recording, stopped when the script ends (even on a failure)
mkdir -p "$modelos" "$root/.cache/videos/voz"
docker image inspect firmlab-videos-voz >/dev/null 2>&1 || docker build -q -t firmlab-videos-voz "$root/tools/videos/voz" >/dev/null
docker rm -f "$name-voz" >/dev/null 2>&1 || true
docker run -d --rm --name "$name-voz" --network host -u "$user" -e HOME=/tmp -e VIDEOS_VOZ -e VIDEOS_VOZ_VELOCIDAD \
  -v "$modelos:/models" -v "$root/.cache/videos/voz:/voz" firmlab-videos-voz /voz "$voz_port" >/dev/null
trap 'docker rm -f "$name-voz" >/dev/null 2>&1 || true' EXIT
i=0
until curl -fsS -o /dev/null "http://127.0.0.1:$voz_port/"; do
  i=$((i + 1)); [ $i -lt 300 ] || { echo "La voz no arrancó:"; docker logs "$name-voz" | tail -5; exit 1; }
  sleep 1
done
# the GPU: with an NVIDIA card (and VIDEOS_GPU not 0) the browser draws the 3D on it, at 60 fps; the
# driver's own libraries are lent to the container read-only (there is no nvidia-container-toolkit
# here). Without one, SwiftShader on the CPU: the 3D scenes come out at about 10 fps.
gpu=""
if [ "${VIDEOS_GPU:-1}" != 0 ] && [ -c /dev/nvidia0 ] && [ -f /usr/share/glvnd/egl_vendor.d/10_nvidia.json ]; then
  lib=/usr/lib/x86_64-linux-gnu
  gpu="-e VIDEOS_GPU=1 -v /usr/share/glvnd/egl_vendor.d/10_nvidia.json:/usr/share/glvnd/egl_vendor.d/10_nvidia.json:ro"
  for d in /dev/nvidia0 /dev/nvidiactl /dev/nvidia-uvm /dev/nvidia-modeset; do [ -c "$d" ] && gpu="$gpu --device $d"; done
  for f in $(cd "$lib" && ls | grep -E '^lib(EGL_nvidia|GLX_nvidia|nvidia-(eglcore|glcore|glsi|tls|gpucomp|allocator|egl-gbm))[.]so'); do
    gpu="$gpu -v $lib/$f:$lib/$f:ro"
  done
  echo "GPU: NVIDIA"
fi
# shellcheck disable=SC2086
docker run --rm --name "$name-pw" --network host --cpus "${VIDEOS_CPUS:-4}" -u "$user" -e HOME=/tmp $gpu \
  -e VIDEOS_URL="$url" -e VIDEOS_VOZ_URL="http://127.0.0.1:$voz_port" -e VIDEOS_DEBUG="${VIDEOS_DEBUG:-}" -v "$root:/repo" -w /repo "$pw" node tools/videos/grabar.ts "$@"
docker run --rm --name "$name-ffmpeg" -u "$user" -e VIDEOS_CRF -e VIDEOS_CLIP_DESDE -v "$root:/repo" -w /repo --entrypoint sh "$ff" \
  tools/videos/codificar.sh "$@"
