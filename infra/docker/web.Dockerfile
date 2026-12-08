# Imagen de la web (dev y build). Node y pnpm fijados; el código se monta o se copia encima.
FROM node:24.23.0-bookworm

# COREPACK_HOME fuera de /root: el contenedor corre con el UID del usuario y debe encontrar pnpm
# ya descargado (sin red), no intentar bajarlo de nuevo.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    COREPACK_HOME=/opt/corepack \
    PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH
RUN corepack enable && corepack prepare pnpm@11.10.0 --activate && pnpm --version \
    && chmod -R a+rX /opt/corepack

WORKDIR /repo
