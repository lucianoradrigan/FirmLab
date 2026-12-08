import * as z from "zod/mini";
import { DatasheetSchema } from "./board.ts";

/**
 * El pack de un microcontrolador (packs/mcus/<id>/mcu.json): lo que una placa necesita saber de
 * su MCU. Un kit de placa nombra pines de esta lista (pins.csv → mcu_pin) y la plataforma toma de
 * aquí sus funciones. El atlas interactivo (chip.json) es aparte y opcional.
 */
export const McuPinSchema = z.strictObject({
  /** Nombre del puerto o GPIO, como lo escribe el fabricante: "GPIO4", "PA5". */
  name: z.string().check(z.regex(/^[A-Z][A-Z0-9_]*$/)),
  /** Funciones del pin: alternativas ("TIM3_CH1 (AF2)"), analógicas ("ADC1_IN1"), de depuración… */
  functions: z.array(z.string()),
  /** Por qué conviene no usarlo a la ligera: strapping, USB, flash, SWD… */
  caution: z.optional(z.string()),
});

export const McuPackSchema = z.strictObject({
  $schema: z.optional(z.string()),
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
  /** "ESP32-S3", "STM32G474RE". */
  name: z.string(),
  vendor: z.string(),
  /** Familia, para agrupar y para el título de la portada: "ESP32", "STM32". */
  family: z.string(),
  core: z.string(),
  maxClockMHz: z.number().check(z.positive()),
  memory: z.strictObject({
    /** Flash interna; las ESP32-S3 la llevan fuera del chip (en el módulo). */
    flashKB: z.optional(z.number().check(z.positive())),
    ramKB: z.number().check(z.positive()),
    notes: z.optional(z.string()),
  }),
  /** Encapsulado al que corresponde la lista de pines ("LQFP64", "QFN56"). */
  package: z.string(),
  pins: z.array(McuPinSchema).check(z.minLength(1)),
  /**
   * true: cada pin trae todas sus funciones. false: solo las que el curso usa y verificó; el resto
   * está en el datasheet (documents).
   */
  functionsComplete: z.boolean(),
  /**
   * Etapa 13.6: tipos de periférico que llegan a cualquier GPIO por una matriz de señales (el GPIO
   * matrix del ESP32-S3), con la sección del manual que lo dice. Un proyecto acepta esas señales
   * en cualquier pin de E/S; las demás tienen que estar en la lista de funciones del pin.
   */
  gpioMatrix: z.optional(z.strictObject({ kinds: z.array(z.enum(["i2c", "uart", "spi", "pwm"])), source: z.string() })),
  /** Instancias de periféricos, con su tipo: { "instance": "USART1", "kind": "uart" }. */
  peripherals: z.array(z.strictObject({ instance: z.string(), kind: z.string() })),
  /** Emulador que ejecuta su firmware real, si hay (paquete en packs/emulators). */
  emulator: z.optional(z.strictObject({ engine: z.string(), notes: z.optional(z.string()) })),
  documents: z.array(DatasheetSchema),
  /** Toolchains por defecto de una placa con este MCU. */
  toolchains: z.array(z.string()),
});

export type McuPack = z.infer<typeof McuPackSchema>;
export type McuPin = z.infer<typeof McuPinSchema>;
