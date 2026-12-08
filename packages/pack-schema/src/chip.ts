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
  usage: UsageRuleSchema,
  chapter: SourceRefSchema,
});

export const ChipPinSchema = z.strictObject({
  gpio: z.int(),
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
  currentMa: z.strictObject({
    min: z.optional(z.number()),
    typ: z.number(),
    max: z.optional(z.number()),
  }),
  keepsOn: z.array(z.string()),
  note: z.optional(Rich),
  source: SourceRefSchema,
});

export const ChipContentSchema = z.strictObject({
  $schema: z.optional(z.string()),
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
