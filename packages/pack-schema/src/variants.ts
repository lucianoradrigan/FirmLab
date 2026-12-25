import * as z from "zod/mini";

// Etapa 22: un lab, varios frameworks. Un tema (blink, ADC + PWM, serie…) se escribe una vez por
// framework y por placa; cada versión es una *variante*. packs/firmware/variants.json las junta
// por tema, y un bloque puede decir en qué frameworks se usa (block.json `variants`). Un lab sin
// variantes declaradas sigue como siempre: su framework actual es su única variante
// (`nativeFramework`).

/** Los frameworks de la matriz (docs/paridad-frameworks.md), en su orden. */
export const FRAMEWORKS = ["arduino-avr", "esp32-arduino", "esp32-idf", "stm32-arduino", "stm32-hal", "rpi-python"] as const;
export type Framework = (typeof FRAMEWORKS)[number];

/**
 * El estado de una variante, el mismo de la matriz:
 * ok ✅ existe y compila · unverified 🟡 existe sin verificar · added ➕ se agregó en esta etapa
 * (y compila) · adapt ⚠️ requiere adaptación · none ❌ no aplica.
 */
export const VARIANT_STATUSES = ["ok", "unverified", "added", "adapt", "none"] as const;
export type VariantStatus = (typeof VARIANT_STATUSES)[number];

/** Dónde corre en FirmLab sin la placa. */
export const VARIANT_EMULATION = ["qemu", "renode", "avr8js", "wasm", "pyodide", "none"] as const;

const Text = z.string().check(z.minLength(1));
const Id = z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/));
const LabId = z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9-]*$/));
const I18n = z.strictObject({ en: Text, es: Text });
const RelPath = z.string().check(z.regex(/^[A-Za-z0-9_][A-Za-z0-9_./()-]*$/));
/** Una imagen de Docker con etiqueta: "firmlab/build-worker:dev", "espressif/idf:v5.5.5". */
const Image = z.string().check(z.regex(/^[a-z0-9][a-z0-9._/-]*:[A-Za-z0-9._-]+$/));

export const LabVariantSchema = z.strictObject({
  framework: z.enum(FRAMEWORKS),
  /** La imagen de Docker que lo compila (o lo corre, en la Pi). */
  toolchain: Image,
  /** packs/boards/<id>. */
  board: Id,
  /** El id del lab: el que lista el runner (GET /api/build/labs) o la lección que lo enseña. Sin lab
   * cuando no existe (⚠️ o ❌): la fila de la matriz dice qué faltaría. */
  lab: z.optional(LabId),
  /** Sus fuentes, relativas a la raíz del repo. */
  files: z.array(RelPath),
  status: z.enum(VARIANT_STATUSES),
  emulation: z.enum(VARIANT_EMULATION),
  /** Lo que cambia en esta placa y este framework: nivel lógico, ADC, pines. */
  notes: z.optional(I18n),
});
export type LabVariant = z.infer<typeof LabVariantSchema>;

export const TOPICS = [
  "gpio",
  "adc-pwm",
  "serial",
  "i2c-sensor",
  "spi",
  "wifi-mqtt",
  "ble",
  "deep-sleep",
  // Etapa 23: ESP-NOW and the project labs OBJ-01…06.
  "espnow",
  "obj-parking",
  "obj-radar",
  "obj-lamp",
  "obj-lock",
  "obj-light",
  "obj-door",
  "obj-motor",
  "uart-buffer",
  "can-filter",
] as const;
export type Topic = (typeof TOPICS)[number];

export const VariantTopicSchema = z.strictObject({
  topic: z.enum(TOPICS),
  title: I18n,
  /** Las lecciones de FirmLab que enseñan este tema (ids de la ruta de labs). */
  lessons: z.array(LabId),
  variants: z.array(LabVariantSchema).check(z.minLength(1)),
});
export type VariantTopic = z.infer<typeof VariantTopicSchema>;

export const VariantsPackSchema = z.strictObject({
  $schema: z.optional(z.string()),
  $comment: z.optional(z.string()),
  topics: z.array(VariantTopicSchema).check(z.minLength(1)),
});
export type VariantsPack = z.infer<typeof VariantsPackSchema>;

/** Lo que un bloque declara de sus variantes (block.json): en qué framework y qué lab lo usa. */
export const BlockVariantSchema = z.strictObject({
  framework: z.enum(FRAMEWORKS),
  toolchain: Image,
  status: z.enum(VARIANT_STATUSES),
  /** El lab que lo usa en ese framework. */
  lab: z.optional(LabId),
  note: z.optional(Text),
});
export type BlockVariant = z.infer<typeof BlockVariantSchema>;

/** El framework de un lab que no declara variantes, por la familia de su placa (compatibilidad hacia atrás). */
export function nativeFramework(mcu: string, runsLinux: boolean): Framework | null {
  if (runsLinux) return "rpi-python";
  if (mcu === "atmega328p") return "arduino-avr";
  if (mcu === "stm32g474") return "stm32-hal";
  if (mcu === "esp32s3") return "esp32-idf";
  return null;
}

/** Las variantes de un tema que se pueden ofrecer en una placa: las que existen (no ⚠️ ni ❌). */
export const usable = (v: LabVariant) => v.status === "ok" || v.status === "added" || v.status === "unverified";
