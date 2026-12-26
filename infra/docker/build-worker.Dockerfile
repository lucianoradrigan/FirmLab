# Compilación de firmware: PlatformIO (labs Arduino de esp-labs) + g++ para los tests de host.
# Las plataformas y toolchains que descarga PlatformIO van a PLATFORMIO_CORE_DIR (en .cache/, un
# volumen del repo), así que se bajan una sola vez con `make bootstrap`.
FROM python:3.13.18-bookworm

RUN pip install --no-cache-dir platformio==6.2.0 && pio --version
# arm-none-eabi-gcc (Debian, GCC 12) para firmware STM32 sin HAL (spike de Renode, Etapa 1).
RUN apt-get update && apt-get install -y --no-install-recommends gcc-arm-none-eabi libnewlib-arm-none-eabi \
 && rm -rf /var/lib/apt/lists/* && arm-none-eabi-gcc --version | head -1
# Las librerías de Arduino que puede incluir un proyecto (Línea P, P7.2): lista fija, con versión y suma.
# Solo sus fuentes; el runner las ofrece a los proyectos y PlatformIO compila las que el programa incluye.
COPY arduino-libs /tmp/arduino-libs
RUN python3 -I /tmp/arduino-libs/install.py /tmp/arduino-libs/libs.json /opt/firmlab/arduino-libs && rm -r /tmp/arduino-libs

ENV PLATFORMIO_CORE_DIR=/repo/.cache/platformio \
    HOME=/tmp
WORKDIR /repo/upstream/esp-labs
