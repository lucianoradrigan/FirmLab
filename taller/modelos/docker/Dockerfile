# banco-blender:4.5 — Blender 4.5 LTS without a UI, for the 3D model workshop (firmlab-modelos).
# The official tarball from download.blender.org, at an exact version, checked against the SHA-256
# in Blender's own checksum file (docker/blender-4.5.18.sha256). Never published; FirmLab does not
# need it: the platform keeps loading .glb files.
#   docker build -t banco-blender:4.5 docker/
#   docker run --rm -u $(id -u):$(id -g) -v $PWD:/w -w /w banco-blender:4.5 blender -b --factory-startup -P script.py -- args
FROM debian:bookworm-20251208-slim
ARG BLENDER=4.5.18
ARG BLENDER_SHA256=1109ac2261edee8d1074283ddefc6f150a7590e1d6c73ac00144ce64cc81ffad
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates xz-utils libx11-6 libxi6 libxxf86vm1 libxfixes3 libxrender1 libxkbcommon0 \
      libsm6 libice6 libgl1 libegl1 libglu1-mesa libgomp1 \
    && rm -rf /var/lib/apt/lists/*
ADD --checksum=sha256:${BLENDER_SHA256} \
    https://download.blender.org/release/Blender4.5/blender-${BLENDER}-linux-x64.tar.xz /tmp/blender.tar.xz
# Checked again here: the classic builder may not enforce ADD --checksum.
RUN echo "${BLENDER_SHA256}  /tmp/blender.tar.xz" | sha256sum -c - \
    && mkdir /opt/blender && tar -xJf /tmp/blender.tar.xz -C /opt/blender --strip-components=1 \
    && rm /tmp/blender.tar.xz && ln -s /opt/blender/blender /usr/local/bin/blender
ENV HOME=/tmp
