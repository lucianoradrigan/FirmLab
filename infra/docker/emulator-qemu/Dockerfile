# Emulador ESP32/ESP32-S3: binarios oficiales de QEMU de Espressif (GPL-2.0), versión fijada.
# Proceso aparte: nunca se enlaza con el código MIT de la plataforma (THIRD_PARTY_NOTICES.md).
FROM debian:bookworm-slim

ARG QEMU_TAG=esp-develop-9.2.2-20261109
ARG QEMU_FILE=qemu-xtensa-softmmu-esp_develop_9.2.2_20261109-x86_64-linux-gnu.tar.xz

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl xz-utils \
      libgcrypt20 libglib2.0-0 libpixman-1-0 libsdl2-2.0-0 libslirp0 python3 \
 && curl -fsSL -o /tmp/qemu.tar.xz \
      "https://github.com/espressif/qemu/releases/download/${QEMU_TAG}/${QEMU_FILE}" \
 && mkdir -p /opt && tar -xJf /tmp/qemu.tar.xz -C /opt && rm /tmp/qemu.tar.xz \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

ENV PATH=/opt/qemu/bin:$PATH
RUN qemu-system-xtensa --version && qemu-system-xtensa -machine help | grep -i esp
WORKDIR /work
