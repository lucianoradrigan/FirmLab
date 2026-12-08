# ESP32-S3

- **`mcu.json`** (pack de MCU): generado a partir de `chip.json` (los 45 GPIO con sus funciones y sus advertencias). Si cambias los pines en `chip.json`, actualiza también `mcu.json`; `packages/pack-schema` comprueba que coincidan.
- **`chip.json`**: el atlas interactivo del chip (bloques, pines, memoria, relojes, energía), con citas a los documentos de Espressif.
