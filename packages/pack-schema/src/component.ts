import * as z from "zod/mini";

// Una pieza curada del curso (packs/components/<id>/component.json): los hechos del datasheet que
// la búsqueda guiada "de la pieza a KiCad" necesita cuando KiCad no trae su símbolo (o para
// auditar el que trae). Mismo modelo que lee apps/api (embedded_ia_api/parts).

const Id = z.string().check(z.minLength(1));

/** Tipos eléctricos de pin de KiCad (los que usa el símbolo generado). */
export const PIN_TYPES = [
  "input",
  "output",
  "bidirectional",
  "tri_state",
  "passive",
  "power_in",
  "power_out",
  "open_collector",
  "open_emitter",
  "no_connect",
  "unspecified",
] as const;

export const ComponentPinSchema = z.strictObject({
  number: z.number().check(z.int(), z.positive()),
  name: Id,
  type: z.enum(PIN_TYPES),
  /** Lado del símbolo generado en que se dibuja. */
  side: z.enum(["left", "right", "top", "bottom"]),
  role: z.string(),
});

export const ComponentPackSchema = z.strictObject({
  $schema: z.optional(z.string()),
  id: z.string().check(z.regex(/^[a-z0-9][a-z0-9-]*$/)),
  mpn: Id,
  manufacturer: Id,
  description: z.string(),
  keywords: z.array(z.string()),
  /** Prefijo de referencia en el esquemático (U, R, J…). */
  reference: z.string().check(z.regex(/^[A-Z]{1,4}$/)),
  datasheet: z.strictObject({
    title: Id,
    url: z.url(),
    /** Qué buscar en el datasheet y dónde (paso 2 del asistente). */
    find: z.array(z.strictObject({ what: z.enum(["pinout", "package", "landPattern", "connection"]), where: Id })),
  }),
  package: z.strictObject({
    name: Id,
    pins: z.number().check(z.int(), z.positive()),
    pitch: z.optional(z.number().check(z.positive())),
    body: z.optional(z.strictObject({ w: z.number().check(z.positive()), h: z.number().check(z.positive()) })),
    /** Footprint de las librerías oficiales de KiCad, "Librería:Nombre". */
    kicadFootprint: z.string().check(z.regex(/^[^:]+:[^:]+$/)),
  }),
  kicad: z.strictObject({
    /** Símbolo oficial de KiCad, o null si no existe (el asistente lo genera desde `pins`). */
    symbol: z.nullable(z.string().check(z.regex(/^[^:]+:[^:]+$/))),
    /** Un símbolo oficial con el que comparar los pines. */
    related: z.optional(z.string().check(z.regex(/^[^:]+:[^:]+$/))),
    note: z.optional(z.string()),
  }),
  /** De dónde salen los datos de pines. */
  source: Id,
  pins: z.array(ComponentPinSchema).check(z.minLength(1)),
});

export type ComponentPack = z.infer<typeof ComponentPackSchema>;
