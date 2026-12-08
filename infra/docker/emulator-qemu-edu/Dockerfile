# qemu-esp32s3-edu: QEMU de Espressif (GPL-2.0) en un tag fijado, con el parche de Embedded IA
# (packs/emulators/qemu-esp32s3/edu: GPIO, LEDC y RMT observables por un chardev "edu").
# La fuente del parche está en el repo; esta imagen la compila. Proceso aparte: nunca se enlaza
# con el código MIT de la plataforma (THIRD_PARTY_NOTICES.md).
# Contexto de build: packs/emulators/qemu-esp32s3/edu
FROM debian:bookworm-slim AS build

ARG QEMU_TAG=esp-develop-9.2.2-20261109
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git build-essential ninja-build \
      python3 python3-venv pkg-config flex bison libglib2.0-dev libpixman-1-dev libgcrypt20-dev \
      libslirp-dev zlib1g-dev \
 && rm -rf /var/lib/apt/lists/*
RUN git clone --depth 1 --branch "${QEMU_TAG}" https://github.com/espressif/qemu.git /src
COPY *.patch /patches/
WORKDIR /src
RUN git apply --verbose /patches/*.patch
RUN ./configure --prefix=/opt/qemu --target-list=xtensa-softmmu --enable-gcrypt --enable-slirp \
      --disable-user --disable-capstone --disable-vnc --disable-gtk --disable-sdl --disable-docs \
      --disable-werror \
 && ninja -C build -j"$(nproc)" qemu-system-xtensa \
 && ninja -C build install

FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgcrypt20 libglib2.0-0 libpixman-1-0 libslirp0 \
      zlib1g python3 \
 && rm -rf /var/lib/apt/lists/*
COPY --from=build /opt/qemu /opt/qemu
ENV PATH=/opt/qemu/bin:$PATH
RUN qemu-system-xtensa --version && qemu-system-xtensa -machine help | grep -i esp32s3
WORKDIR /work
