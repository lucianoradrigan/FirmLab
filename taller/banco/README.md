# firmlab-banco — Banco de pruebas de placas y sensores para FirmLab

Repo de la **Parte B** del plan FirmLab: se mide una placa real para entregarle a FirmLab datos
reales. Sirve para **cualquier placa** con un ESP32 (S3, C3, C6…) y sensores BMI270, BMM350 o
BME688 en I²C: lo propio de cada placa vive en su perfil (`placas/<id>/placa.json`), no en el
código. La primera placa medida es la **IM‑V2**.

Lo que produce:

- la **ficha de la placa** (kit `custom` con lo verificado en el hardware);
- las **calibraciones** de cada chip;
- **capturas** de escenarios reales (quieto, giros, soplidos…);
- **modelos de sensor** (regresores) ajustados y validados con esas capturas.

El contrato que define el formato de todo esto está en
[`docs/contrato-banco-plataforma.md`](docs/contrato-banco-plataforma.md). El banco **no modifica
la plataforma**: la usa solo para leer y compilar.

## Estructura

```
placas/<id>/placa.json   perfil de cada placa (placas/_plantilla/ es el punto de partida)
vendor/firmlab/          clon de FirmLab fijo en el commit 42c3522 (solo lectura; no se versiona aquí)
firmware/                diagnóstico y captura (ESP‑IDF), comunes a todas las placas; comun/ trae la consola
herramientas/            compilar, capturar, calibrar, ajustar, validar (Python) y su imagen de contenedor
crudo/<id>/              datos crudos por placa (no se versionan ni se entregan)
entregas/                lo que incorpora la Parte C: placas/<id>/ y sensores/<sensor>/
```

## Agregar una placa

1. **Perfil.** Copia `placas/_plantilla/` a `placas/<id>/` y completa `placa.json` con el
   esquemático: MCU (`objetivo`), consola (`usb-serial-jtag` si el USB va directo al chip, `uart`
   si hay un puente USB‑UART), pines del I²C, GPIO reservados (flash, PSRAM, USB, arranque), las
   líneas de `sdkconfig` de su módulo (flash, PSRAM), sus sensores y, si tiene, el expansor y los
   dispositivos SPI. Revísalo con `python3 -I herramientas/perfil.py <id>`.
2. **Diagnóstico.** `python3 -I herramientas/compilar.py --firmware diagnostico --placa <id> --flashear --puerto <puerto>`
   (con el puerto confirmado con el dueño) y
   `docker run … banco-py:1 python -I herramientas/diagnostico.py --placa <id> --puerto <puerto>`:
   chip, PSRAM, escaneo I²C, IDs y una lectura de cada sensor.
3. **Captura.** `compilar.py --firmware captura --placa <id> --flashear --puerto <puerto>`; después
   `calibrar.py --placa <id> --chip chip-<letra>` y, sin supervisión,
   `herramientas/lote_quieto.sh <id> chip-<letra> <puerto>` (tres sesiones de 20 min).
4. **Modelos.** `herramientas/modelos_quieto.sh crudo/<id>/lote`: ajusta, valida, copia las
   capturas a `entregas/` y corre `validar_entrega.py`.

Cada chip físico lleva un nombre nuevo (`chip-a`, `chip-b`…), también entre placas: así los
modelos de dos placas no chocan. Las herramientas no tienen valor por omisión para el chip.
Nombres y descripciones de los modelos se generan de la captura (`herramientas/textos.py`); lo
raro de una placa va en `notas_modelos` de su perfil.

Probado: la IM‑V2 en el hardware (diagnóstico, captura de 30 s con los tres sensores, calibración
idéntica a la entregada); el firmware compila sin advertencias también para un ESP32‑S3 con consola
UART, microSD con CS por GPIO y sin expansor, y para un ESP32‑C3 con USB‑Serial/JTAG.

## Preparar el entorno

```sh
# FirmLab, fijo en 42c3522
git clone <ruta-o-url-de-FirmLab> vendor/firmlab
git -C vendor/firmlab checkout --detach 42c3522

# Contenedores (etiquetas exactas)
docker pull espressif/idf:v5.5.5           # ESP‑IDF 5.5.5, la versión de los bloques de FirmLab; esptool 4.12.0
docker build -t banco-py:1 -f herramientas/docker/Dockerfile.py herramientas   # Python 3.12.16
```

Digests usados:

- `espressif/idf:v5.5.5` → `sha256:a9231d0697ab8f7517cc072e93b7c83e04907bfbfba80b6440d7dbbf90665cf2`
- `python:3.12.16-slim` → `sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016`

## Reglas de uso

- El puerto de la placa se pasa a los contenedores con `--device <puerto confirmado>`;
  nunca se flashea un puerto que el dueño no haya confirmado. Sin `erase_flash` sin permiso.
- Los contenedores de este banco llevan el prefijo `banco-`. No se usan los puertos 5180, 8000 ni 8001.
- En `entregas/` no van MAC, números de serie, SSID, claves, IP ni correos. Los chips se llaman `chip-a`, `chip-b`…
- Este repo se sube solo a su remoto privado (`lucianoradrigan/firmlab-banco`).

## Placas medidas

### IM‑V2 (`placas/im-v2/`)

- Puerto confirmado con el dueño el 2026-12-13: `/dev/ttyACM0`, VID:PID `303a:1001`
  (USB‑Serial/JTAG nativo del ESP32‑S3). Al desconectar la placa desapareció el puerto y al
  conectarla volvió; no había otra placa conectada.
- El enlace estable `/dev/serial/by-id/usb-Espressif_USB_JTAG_serial_debug_unit_<id>-if00` lleva la
  MAC del chip: no se escribe en ningún archivo versionado.
- La placa tiene **batería conectada**: antes de cualquier prueba de energía o de deep sleep,
  preguntarle al dueño cómo está conectada.
- Sus datos de la primera tanda están en `crudo/lote/` (antes de que el banco separara los crudos
  por placa); los nuevos van a `crudo/im-v2/`.
