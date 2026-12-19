# firmlab-modelos — taller de modelos 3D de FirmLab (Fase 1)

Taller aparte para rediseñar los modelos 3D de las placas de FirmLab con Blender, sin tocar
FirmLab. **Blender no entra a FirmLab:** la plataforma sigue cargando archivos `.glb`. Lo que sale
de aquí (`entregas/<id>/board.glb`) se propone para la Fase 2, con un PR en FirmLab.

## Cómo rehacer todo

```sh
# 1. El clon de FirmLab (solo lectura), en el commit de origin/main del 2026-12-14
git clone ../FirmLab vendor/firmlab && git -C vendor/firmlab checkout ee8521f && git -C vendor/firmlab remote remove origin
# Sus dependencias (en Docker, sin tocar el FirmLab del dueño)
docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -e CI=true -v $PWD/vendor/firmlab:/repo -w /repo node:24.14.0-slim \
  sh -c 'mkdir -p /tmp/bin && corepack enable --install-directory /tmp/bin && PATH=/tmp/bin:$PATH pnpm install --frozen-lockfile --store-dir /tmp/pnpm-store'
# El gancho de captura del visor (solo desarrollo; nunca se commitea en el clon)
git -C vendor/firmlab apply ../../scripts/clon-captura.patch

# El arreglo de velocidad de la IM-V2 (8bd1b73 + e64fd66 de etapa-18; main no lo tiene): sin él,
# girar la IM-V2 gasta ~3,8 s de JS cada 2 s de arrastre
git -C vendor/firmlab apply ../../scripts/clon-oclusion.patch

# 2. La imagen de Blender 4.5.18 LTS (tarball oficial, SHA-256 verificado)
docker build -t banco-blender:4.5 docker/

# 3. Las herramientas de Node (desempacar meshopt para Blender; gltfpack 1.1.0, como FirmLab)
docker run --rm -u $(id -u):$(id -g) -e HOME=/tmp -v $PWD/tools-node:/t -w /t node:24.14.0-slim npm ci

# 4. El visor de revisión en el puerto 5293
docker run -d --name banco-modelos-web --cpus 2 --network host -u $(id -u):$(id -g) -e HOME=/tmp \
  -v $PWD/vendor/firmlab:/repo -w /repo/apps/web node:24.14.0-slim npx vite --port 5293 --strictPort --host 127.0.0.1
# Detenerlo: docker stop banco-modelos-web && docker rm banco-modelos-web

# 5. Una placa de punta a punta (desempacar, Blender, gltfpack, validar, métricas)
#    El modelo del clon se lee siempre de su commit, no del árbol de trabajo.
scripts/placa.sh im-v2
FM_REUSAR=1 scripts/placa.sh im-v2          # solo materiales: reutiliza el horneado anterior
scripts/variante-reducida.sh raspberry-pi-5 # opcional: variante con menos triángulos
scripts/liviana.sh im-v2                    # FirmLab 20.7: board-lite.glb para la calidad básica
                                            # (receta en la clave "liviana" de placas/<id>.json)

# FirmLab Etapa 25: dos placas cuya entrada ya no sale del clon (la "entrada" de placas/<id>.json)
#   Arduino Uno R3: el GLB que hace tools/board3d/uno-oficial.sh de FirmLab (diseño oficial de
#   Arduino + librería 3D de KiCad, CC BY-SA 4.0), copiado a trabajo/arduino-uno-r3/fuente/board.glb
#   Raspberry Pi Zero 2 W: modelo propio (MIT) con las medidas de placas/raspberry-pi-zero-2w.medidas.json
scripts/zero2w.sh && scripts/placa.sh raspberry-pi-zero-2w && scripts/liviana.sh raspberry-pi-zero-2w
#   (scripts/zero2w.sh --header: la variante con el header soldado, no publicada)

# ESP32-S3 y NUCLEO se dibujan en código: primero se exportan del visor a GLB
scripts/exportar-dibujo.sh esp32-s3-devkitc1 && scripts/placa.sh esp32-s3-devkitc1

# 6. Ver los modelos nuevos o la luz propuesta en el visor del clon (sin commits)
scripts/clon-modelos.sh nuevos      # o: originales
scripts/clon-luz.sh propuesta       # o: actual

# 7. Capturas (4 ángulos × 2 temas, FPS) y la galería
scripts/capturar.sh entregas/capturas/despues im-v2,arduino-uno-r3 light,dark iso,frontal,chip,abajo fps
python3 -I scripts/galeria.py       # → entregas/revision.html
```

## Piezas del banco 3D (FirmLab Etapa 28A)

```sh
scripts/pieza.sh led                 # ficha piezas/led.json → trabajo/piezas/led.glb + .png, validada
scripts/pieza.sh led green           # una variante (color, valor de la resistencia, LCD azul o I²C)
python3 -I scripts/entregar.py led led-green   # copia a entregas/piezas/ y actualiza manifest.json
# la lámina de revisión, con el Uno liviano desempacado (tools-node/desempacar.mjs)
docker run --rm -u $(id -u):$(id -g) -v $PWD:/w -w /w banco-blender:4.5 blender -b --factory-startup \
  -P scripts/lamina.py -- /w/docs/lamina-28a.png trabajo/lamina/uno-lite.glb entregas/piezas/*.glb
```

El contrato con FirmLab (nodos `pin:`, `emit:`, `anim:`, `screen:` y la rejilla de la protoboard) está
en `scripts/pieza.py` y lo comprueba `scripts/validar_pieza.py`. Bitácora: `docs/auditoria-etapa-28a.md`.

## Carpetas

| Carpeta | Qué hay |
|---|---|
| `docker/` | Dockerfile de Blender y su checksum oficial |
| `tools-node/` | `desempacar.mjs` (meshopt → GLB plano para Blender) y `gltfpack` 1.1.0 |
| `estilo/` | guía de estilo (`guia.md`), materiales PBR (`materiales.json`), ángulos de cámara (`angulos.json`) |
| `placas/<id>.json` | configuración de rediseño de cada placa (reglas de clasificación, bisel, horneado) |
| `scripts/` | `redisenar.py` (en Blender), `validar.py`, `glb.py`, `inventario.py`, capturas y galería |
| `entregas/` | `<id>/board.glb`, `metricas.json`, `antes-despues.png`, `NOTAS.md`; `revision.html`; el parche del visor |
| `piezas/<id>.json` | Etapa 28A: ficha de cada pieza del banco (medidas, fuentes, pines, formas) |
| `entregas/piezas/` | Etapa 28A: los GLB de las piezas, su imagen fija y `manifest.json` |
| `trabajo/` | intermedios (no se versionan) |
