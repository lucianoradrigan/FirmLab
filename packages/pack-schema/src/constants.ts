// Listas cerradas de los packs, sin zod: el dominio de apps/web las importa sin cargar validación.

export const BLOCK_FAMILIES = [
  "system",
  "memory",
  "security",
  "connectivity",
  "timing",
  "analog",
  "radio",
] as const;

export const PIN_FUNCTION_KINDS = [
  "adc",
  "touch",
  "rtc",
  "uart",
  "spi",
  "usb",
  "jtag",
  "clock",
  "strap",
  // Etapa 13.9: los chips que no tienen GPIO matrix nombran estas funciones pin a pin.
  "i2c",
  "pwm",
  "timer",
  "interrupt",
  // Etapa 14.4: las funciones de los conectores de las Raspberry Pi (RP1 y BCM2835).
  "i2s",
  "sdio",
  "display",
  "audio",
  "pio",
] as const;

// Pistas del curso. Las reglas de uso las nombran y cada placa dice cuáles muestra; se revisará
// cuando los cursos sean packs (Etapa 4).
export const TRACK_IDS = ["intro", "display", "wifi", "rfid", "sensors", "iot", "ble", "sound", "stm32", "idf", "rpi", "arduino", "power", "colegio"] as const;

// Modelos 3D que la web sabe construir sin archivo (apps/web/src/features/home/board3d).
/** How a model file sits in the scene: in the board's own frame (mm, the anchors' frame) or fitted. */
export const MODEL_FRAMES = ["board", "fit"] as const;

export const PROCEDURAL_MODELS = ["esp32-devkitc", "nucleo-64", "generic-board"] as const;
