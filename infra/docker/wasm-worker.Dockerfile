# Compilador de los drivers de la ESP32 a WebAssembly (Etapa 17.5): wasi-sdk (clang + wasi-libc,
# Apache-2.0 WITH LLVM-exception, ver THIRD_PARTY_NOTICES.md) en una imagen chica. El runner lo
# lanza como contenedor hermano desechable, sin red, con el repo en solo lectura; el script que
# compila es tools/wasm/compile.sh del repo, nunca algo del alumno. Contexto de build: infra/docker.
FROM debian:bookworm-20251208-slim

ARG WASI_SDK_VERSION=34.0
ARG TARGETARCH=amd64
ARG WASI_SDK_SHA256_AMD64=b761e3a0721dbae9c09a0059e5fdb2bf917d1b4a8a7b430fb3b5aafb0984b2c4
ARG WASI_SDK_SHA256_ARM64=f7e243dff54d60bcc576e94d6166b69f410f2500ae4a9ceef34315be10e77971
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && arch="$([ "$TARGETARCH" = arm64 ] && echo arm64 || echo x86_64)" \
 && sum="$([ "$TARGETARCH" = arm64 ] && echo "$WASI_SDK_SHA256_ARM64" || echo "$WASI_SDK_SHA256_AMD64")" \
 && major="${WASI_SDK_VERSION%%.*}" \
 && curl -fsSL -o /tmp/wasi-sdk.tgz \
    "https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-${major}/wasi-sdk-${WASI_SDK_VERSION}-${arch}-linux.tar.gz" \
 && echo "${sum}  /tmp/wasi-sdk.tgz" | sha256sum -c - \
 && mkdir -p /opt/wasi-sdk && tar -xzf /tmp/wasi-sdk.tgz -C /opt/wasi-sdk --strip-components=1 \
 && rm /tmp/wasi-sdk.tgz \
 && rm -rf /opt/wasi-sdk/share/wasi-sysroot/lib/wasm32-wasip2 /opt/wasi-sdk/share/wasi-sysroot/lib/wasm32-wasip3 \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/* \
 && /opt/wasi-sdk/bin/clang --version

ENV WASI_SDK=/opt/wasi-sdk PATH=/opt/wasi-sdk/bin:$PATH HOME=/tmp
WORKDIR /work
