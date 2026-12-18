import * as z from "zod/mini";

// Etapa 24.1: the two sections of the platform. Universidad is the course as it was; Colegio is the
// last school cycle (14 to 18), with the Uno and the Arduino language only. A pack, a lab, a route,
// a part or a guide says which section shows it; without the field it is Universidad's, so
// everything written before Etapa 24 stays where it was.

export const NIVELES = ["universidad", "colegio", "ambos"] as const;
export type Nivel = (typeof NIVELES)[number];
export const NivelSchema = z.enum(NIVELES);

/** The two sections a reader can be in (a pack's `ambos` is in both). */
export const SECCIONES = ["universidad", "colegio"] as const;
export type Seccion = (typeof SECCIONES)[number];

/** Whether something marked `nivel` (or nothing: Universidad) is shown in a section. */
export const visibleIn = (seccion: Seccion, nivel: Nivel | undefined): boolean =>
  (nivel ?? "universidad") === "ambos" || (nivel ?? "universidad") === seccion;

/**
 * A lab's own file (packs/firmware/<pack>/labs/<ID>/lab.json): the block files copied next to the
 * sketch before it is built (Etapa 22) and, since Etapa 24, its section.
 */
export const LabFileSchema = z.strictObject({
  $comment: z.optional(z.string()),
  blockFiles: z.optional(z.record(z.string(), z.array(z.string()))),
  nivel: z.optional(NivelSchema),
});
export type LabFile = z.infer<typeof LabFileSchema>;

/** One page PhD Radrigan may link to (packs/routes/catalog.json, written by the web's tests). */
export const RouteEntrySchema = z.strictObject({
  route: z.string().check(z.regex(/^\//)),
  kind: z.enum(["page", "lesson", "code", "theory", "tutorial", "calculator", "board", "help"]),
  title: z.strictObject({ en: z.string(), es: z.string() }),
  text: z.strictObject({ en: z.string(), es: z.string() }),
  boards: z.optional(z.array(z.string())),
  nivel: z.optional(NivelSchema),
});
export const RouteCatalogSchema = z.strictObject({
  $comment: z.optional(z.string()),
  routes: z.array(RouteEntrySchema),
});
