# Emulador STM32 (y otras familias): Renode portable (MIT), versión fijada.
FROM debian:bookworm-slim

ARG RENODE_VERSION=1.17.1

RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl libicu72 python3 \
 && curl -fsSL -o /tmp/renode.tar.gz \
      "https://github.com/renode/renode/releases/download/v${RENODE_VERSION}/renode-${RENODE_VERSION}.linux-portable.tar.gz" \
 && mkdir -p /opt/renode && tar -xzf /tmp/renode.tar.gz -C /opt/renode --strip-components=1 \
 && rm /tmp/renode.tar.gz \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

ENV PATH=/opt/renode:$PATH \
    HOME=/tmp
# La comprobación crea /tmp/.config como root: se borra para que el UID del usuario pueda crearlo.
RUN renode --version && rm -rf /tmp/.config
WORKDIR /work
