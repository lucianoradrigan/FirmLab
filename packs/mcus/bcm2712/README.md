# BCM2712 (Raspberry Pi 5)

SoC de la Raspberry Pi 5 (`packs/boards/raspberry-pi-5`). Corre Linux: no es un microcontrolador.

- **`mcu.json`:** solo las funciones de los pines del conector de 40 pines que usa el curso. Vienen del capítulo «Raspberry Pi 5 and Zero 2 W hardware» del handbook de firmware v9 (tabla del conector, asignación de periféricos y `pins/03_rpi.tex`). `functionsComplete` es `false`: las funciones ALT completas están en el documento RP1 de Raspberry Pi Ltd (enlazado).
- En la Pi 5 los GPIO del conector los maneja el controlador **RP1** (por PCIe), no el BCM2712 directamente. La numeración BCM sigue siendo la que usan las bibliotecas.
- **Sin emulación:** es una SBC con Linux. La guía la muestra en nivel **Catálogo**, y sus labs son de hardware real (código Python de solo lectura).
- **`chip.json`** (Etapa 13.9): la hoja de datos del chip. Su portada explica los dos chips (BCM2712 y RP1) y el bloque **RP1** dice de dónde salen los GPIO del conector; citas al product brief de la Pi 5 (`C`), al documento «RP1 peripherals» (`T`) y a la documentación de hardware de raspberrypi.com (`X`). Sin mapa de memoria, relojes ni consumo: en un SoC con Linux los gestiona el sistema.
