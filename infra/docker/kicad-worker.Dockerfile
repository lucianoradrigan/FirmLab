# KiCad 10 + el API (FastAPI). Contexto de build: apps/api (requirements fijados).
# La imagen oficial trae kicad-cli, pcbnew (Python) y las librerías oficiales con sus modelos 3D.
FROM kicad/kicad:10.0.8-full

USER root
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt requirements-dev.txt /opt/api-src/
# --system-site-packages: el venv ve el pcbnew de KiCad; lo demás queda fijado aquí.
RUN python3 -m venv --system-site-packages /opt/api \
    && /opt/api/bin/pip install --no-cache-dir -r /opt/api-src/requirements-dev.txt

# Tablas de librerías por defecto de KiCad, legibles con cualquier UID (el contenedor corre con
# el del usuario): sin ellas ERC/DRC avisan de librerías "no configuradas".
ENV KICAD_CONFIG_HOME=/opt/kicad-config
RUN mkdir -p /opt/kicad-config/10.0 \
    && cp /usr/share/kicad/template/sym-lib-table /usr/share/kicad/template/fp-lib-table /opt/kicad-config/10.0/ \
    && chmod -R a+rwX /opt/kicad-config

ENV PATH=/opt/api/bin:$PATH PYTHONDONTWRITEBYTECODE=1
USER kicad
WORKDIR /repo/apps/api
CMD ["uvicorn", "embedded_ia_api.main:app", "--host", "0.0.0.0", "--port", "8000"]
