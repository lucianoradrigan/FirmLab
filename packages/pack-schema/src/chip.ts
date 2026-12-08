import * as z from "zod/mini";
import { BLOCK_FAMILIES, PIN_FUNCTION_KINDS } from "./constants.ts";
import { UsageRuleSchema } from "./usage.ts";

// Contenido curado de un microcontrolador (packs/mcus/<mcu>/chip.json): lo que muestran las
// páginas de la hoja de datos. Mismo modelo que apps/web/src/domain/chip.ts; los textos `Rich`
// admiten <b>, <i>, <code> (los interpreta RichText, nunca como HTML crudo).

/** Sección del documento de referencia en que se apoya un dato. */
export const SourceRefSchema = z.strictObject({
  /** "A" placa, "M" módulo, "C" datasheet del chip, "T" manual técnico, "X" apéndices. */
  doc: z.enum(["A", "M", "C", "T", "X"]),
  section: z.string().check(z.minLength(1)),
});

const Rich = z.string();
const Id = z.string().check(z.minLength(1));

export const ChipFactSchema = z.strictObject({
  id: Id,
  text: Rich,
  importance: z.enum(["key", "gotcha", "detail"]),
  source: SourceRefSchema,
});

export const HeadlineNumberSchema = z.strictObject({
  id: Id,
  value: z.number(),
  unit: z.string(),
  label: z.string(),
  source: SourceRefSchema,
});

export const KeyRegisterSchema = z.strictObject({
  symbol: z.string(),
  offset: z.string(),
  fields: z.array(z.strictObject({ bits: z.string(), symbol: z.string(), does: Rich })),
  source: SourceRefSchema,
});

export const ChipBlockSchema = z.strictObject({
  id: Id,
  family: z.enum(BLOCK_FAMILIES),
  name: z.string(),
  short: Rich,
  icon: z.string(),
  depth: z.enum(["full", "listed"]),
  spark: z.optional(z.strictObject({ value: z.number(), unit: z.string(), max: z.number() })),
  facts: z.array(ChipFactSchema),
  registers: z.optional(z.array(KeyRegisterSchema)),
  /** Etapa 14.4: las señales de la escena del bloque, con los nombres del datasheet (los de sus pines). */
  lines: z.optional(z.array(z.string()).check(z.minLength(1), z.maxLength(6))),
  usage: UsageRuleSchema,
  chapter: SourceRefSchema,
});

export const ChipPinSchema = z.strictObject({
  /** Número del GPIO, o la posición del pin en la lista cuando el chip nombra sus pines por puerto. */
  gpio: z.int(),
  /** Etapa 13.9: el nombre del pin cuando no es «GPIO n» (PB5, PA0). */
  name: z.optional(z.string()),
  functions: z.array(z.strictObject({ kind: z.enum(PIN_FUNCTION_KINDS), symbol: z.string() })),
  strapping: z.optional(z.string()),
  gotchas: z.optional(z.array(z.string())),
  onHeader: z.boolean(),
});

export const GotchaSchema = z.strictObject({
  id: Id,
  title: z.string(),
  text: Rich,
  pins: z.optional(z.array(z.int())),
  blocks: z.optional(z.array(z.string())),
  source: SourceRefSchema,
});

export const MemoryRegionSchema = z.strictObject({
  id: Id,
  name: z.string(),
  kind: z.enum(["rom", "sram", "rtc", "flash", "psram", "peripheral"]),
  bus: z.enum(["instruction", "data", "both"]),
  start: z.string(),
  end: z.string(),
  yours: z.optional(z.boolean()),
  note: z.optional(Rich),
  source: SourceRefSchema,
});

export const ClockNodeSchema = z.strictObject({
  id: Id,
  name: z.string(),
  kind: z.enum(["source", "pll", "divider", "consumer"]),
  mhz: z.optional(z.array(z.number())),
  source: SourceRefSchema,
});

export const ClockEdgeSchema = z.strictObject({
  from: z.string(),
  to: z.string(),
  label: z.optional(z.string()),
});

export const PowerModeSchema = z.strictObject({
  id: Id,
  name: z.string(),
  /** Etapa 14.4: ausente cuando ningún documento público da la cifra. */
  currentMa: z.optional(z.strictObject({
    min: z.optional(z.number()),
    typ: z.number(),
    max: z.optional(z.number()),
  })),
  keepsOn: z.array(z.string()),
  note: z.optional(Rich),
  source: SourceRefSchema,
});

/**
 * Etapa 13.9: de qué chip es el contenido y en qué documentos se apoyan sus citas. Las letras de
 * `source.doc` se resuelven contra `docs` (título y URL oficial). Sin `docs`, las citas abren el
 * lector de la referencia de Espressif (el ESP32-S3). `descent` y `book`: las páginas que solo
 * existen para un chip (el descenso 3D desde la DevKitC, el libro de la referencia).
 */
/**
 * Etapa 14.4: el encapsulado que dibuja el descenso 3D. Con `bodyMm` (largo, ancho, alto) y
 * `pitchMm`, a escala y citado; sin ellos, el fabricante no publica el dibujo y la escena lo
 * dibuja esquemático (el texto lo dice). `part`: la pieza del pack de la placa donde está el chip.
 */
export const ChipPackageSchema = z.strictObject({
  kind: z.enum(["dip", "lqfp", "bga", "sip"]),
  pins: z.optional(z.int().check(z.positive())),
  bodyMm: z.optional(z.tuple([z.number(), z.number(), z.number()])),
  pitchMm: z.optional(z.number()),
  part: z.string(),
  text: Rich,
  source: SourceRefSchema,
});

/** Etapa 14.4: cómo elige el chip su arranque cuando ningún pin lo decide (o además de los pines). */
export const ChipBootSchema = z.strictObject({ text: Rich, source: SourceRefSchema });

export const ChipAboutSchema = z.strictObject({
  name: z.string().check(z.minLength(1)),
  /** La frase de la portada del chip; sin ella, la del ESP32-S3 en el texto de la interfaz. */
  lead: z.optional(z.string()),
  docs: z.optional(z.partialRecord(z.enum(["A", "M", "C", "T", "X"]), z.strictObject({ title: z.string(), url: z.url() }))),
  descent: z.boolean(),
  book: z.boolean(),
  package: z.optional(ChipPackageSchema),
  boot: z.optional(ChipBootSchema),
});

export const ChipContentSchema = z.strictObject({
  $schema: z.optional(z.string()),
  about: ChipAboutSchema,
  headline: z.array(HeadlineNumberSchema),
  facts: z.array(ChipFactSchema),
  blocks: z.array(ChipBlockSchema),
  pins: z.array(ChipPinSchema),
  gotchas: z.array(GotchaSchema),
  memory: z.array(MemoryRegionSchema),
  clocks: z.strictObject({ nodes: z.array(ClockNodeSchema), edges: z.array(ClockEdgeSchema) }),
  power: z.array(PowerModeSchema),
});

export type ChipContentPack = z.infer<typeof ChipContentSchema>;
