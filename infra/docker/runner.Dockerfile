# Runner de Embedded IA (apps/runner): compila el código del alumno y lo emula, cada trabajo en un
# contenedor hermano desechable. Solo necesita Python y el CLI de Docker (el daemon es el del host,
# por el socket montado en compose: ver docs/emulacion.md). Contexto de build: apps/runner.
FROM python:3.13.18-slim-bookworm

ARG DOCKER_CLI_VERSION=29.1.3
ARG TARGETARCH=amd64
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
 && arch="$([ "$TARGETARCH" = arm64 ] && echo aarch64 || echo x86_64)" \
 && curl -fsSL "https://download.docker.com/linux/static/stable/${arch}/docker-${DOCKER_CLI_VERSION}.tgz" \
    | tar -xz -C /usr/local/bin --strip-components=1 docker/docker \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/* \
 && docker --version

COPY requirements.txt requirements-dev.txt /opt/runner-src/
RUN pip install --no-cache-dir -r /opt/runner-src/requirements-dev.txt

ENV PYTHONDONTWRITEBYTECODE=1 HOME=/tmp
CMD ["uvicorn", "embedded_ia_runner.main:app", "--host", "0.0.0.0", "--port", "8001"]
