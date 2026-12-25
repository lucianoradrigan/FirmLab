# RP3A0 (Raspberry Pi Zero 2 W)

System-in-package de la Raspberry Pi Zero 2 W (`packs/boards/raspberry-pi-zero-2w`): un BCM2710A1 y 512 MB de RAM. Corre Linux: no es un microcontrolador.

- **Sin emulación:** es una SBC con Linux. La guía la muestra en nivel **Catálogo**, y sus labs son de hardware real (código Python de solo lectura).
- **`chip.json`** (Etapa 13.9): la hoja de datos del chip, con citas al product brief de la Zero 2 W (`C`), a «BCM2835 ARM Peripherals» (`T`; la documentación de Raspberry Pi sobre el RP3A0, el BCM2837 y el BCM2836, abierta el 2026-12-25, dice que la arquitectura es la misma con otros núcleos ARM) y a la documentación de hardware de raspberrypi.com (`X`).
