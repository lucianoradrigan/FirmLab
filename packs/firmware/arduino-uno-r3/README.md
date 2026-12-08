# Arduino Uno R3: firmware de los labs UNO-0x

Proyecto PlatformIO (`platformio.ini`, plataforma `atmelavr@5.1.0`, núcleo Arduino AVR) de la
pista **arduino** (`apps/web/src/content/lessons/arduino.ts`). Cada lab está en
`labs/UNO-0x/src/main.cpp`, con un README de una línea que el lector de código usa como título.

- Compilar un lab a mano: `make uno LAB=UNO-01` (copia el lab a `src/` y corre `pio run` en el
  contenedor `build-worker`); el resultado es `.pio/build/uno/firmware.hex`.
- La web lo compila con el runner (`apps/runner`, familia `uno-labs`) y lo corre en el navegador
  con avr8js (`packages/sim-core`, Etapa 11.2).
- Código propio del curso, MIT, como el resto de la plataforma.
