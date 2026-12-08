# ATmega328P

Microcontrolador del Arduino Uno R3 (`packs/boards/arduino-uno-r3`).

- **`mcu.json`** (pack de MCU, esquema `packages/pack-schema/schema/mcu.schema.json`): núcleo AVR de 8 bits, 32 KB de flash, 2 KB de SRAM y 1 KB de EEPROM; los 23 pines de E/S del DIP-28 (PB0–PB7, PC0–PC6, PD0–PD7) con sus funciones alternativas completas (tabla «Pin configurations» y §14.3 «Alternate port functions» del datasheet DS40002061); los periféricos; el emulador (avr8js, en el navegador) y el datasheet de Microchip (solo enlace).
- **Pines del cristal y reset:** PB6/PB7 llevan el cristal de 16 MHz del Uno y PC6 es RESET; están marcados con `caution`.
- **`chip.json`** (Etapa 13.9): la hoja de datos interactiva del chip (bloques, pines, memoria, relojes, consumo), con cada dato citado de la hoja de datos de Microchip DS40002061B (letra `C`). Lo genera un script a partir de datos verificados; los pines siguen el orden de `mcu.json`.
