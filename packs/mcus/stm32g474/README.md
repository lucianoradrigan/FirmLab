# STM32G474RE

Microcontrolador de la NUCLEO-G474RE (`packs/boards/nucleo-g474re`).

- **`mcu.json`** (pack de MCU, esquema `packages/pack-schema/schema/mcu.schema.json`): núcleo, reloj, memoria, los 52 pines de E/S del LQFP64, los periféricos, el emulador (Renode) y los documentos de ST. Los kits de placa (`docs/board-kit.md`) nombran pines de esta lista.
- **Funciones de los pines:** solo las que el curso usa y verificó, tomadas del capítulo «STM32G474RE pin assignment» del handbook de firmware v9 (que cita las tablas 12–13 del datasheet DS12288) y del UM2505 para lo que es propio de la NUCLEO (LPUART1 del ST-LINK, LD2, B1). Por eso `functionsComplete` es `false`: la tabla completa de funciones alternativas está en el datasheet y falta transcribirla.
- **Sin `chip.json` todavía:** el atlas interactivo (bloques, memoria, relojes, energía) existe solo para el ESP32-S3; la sección «Hoja de datos» de la guía lo indica para esta placa. Para agregarlo: `chip.json` con `packages/pack-schema/schema/chip.schema.json`, citando DS12288 y RM0440.
