# RP3A0 (Raspberry Pi Zero 2 W)

System-in-package de la Raspberry Pi Zero 2 W (`packs/boards/raspberry-pi-zero-2w`): un BCM2710A1 y 512 MB de RAM. Corre Linux: no es un microcontrolador.

- **Sin emulación:** es una SBC con Linux. La guía la muestra en nivel **Catálogo**, y sus labs son de hardware real (código Python de solo lectura).
- **`chip.json`** (Etapa 13.9): la hoja de datos del chip, con citas al product brief de la Zero 2 W (`C`), a «BCM2835 ARM Peripherals» (`T`, la referencia de la familia; que valga sin cambios para el BCM2710A1 está por verificar) y a la documentación de hardware de raspberrypi.com (`X`).
