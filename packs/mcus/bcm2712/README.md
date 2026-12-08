# BCM2712 (Raspberry Pi 5)

SoC de la Raspberry Pi 5 (`packs/boards/raspberry-pi-5`). Corre Linux: no es un microcontrolador.

- **`mcu.json`:** solo las funciones de los pines del conector de 40 pines que usa el curso. Vienen del capítulo «Raspberry Pi 5 and Zero 2 W hardware» del handbook de firmware v9 (tabla del conector, asignación de periféricos y `pins/03_rpi.tex`). `functionsComplete` es `false`: las funciones ALT completas están en el documento RP1 de Raspberry Pi Ltd (enlazado).
- En la Pi 5 los GPIO del conector los maneja el controlador **RP1** (por PCIe), no el BCM2712 directamente. La numeración BCM sigue siendo la que usan las bibliotecas.
- **Sin emulación:** es una SBC con Linux. La guía la muestra en nivel **Catálogo**, y sus labs son de hardware real (código Python de solo lectura).
