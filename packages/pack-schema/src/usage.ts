import * as z from "zod/mini";
import { TRACK_IDS } from "./constants.ts";


/**
 * Cuándo una lección cuenta como que usa algo (un bloque del chip, una pieza de la placa).
 * La lección lo usa si CUALQUIER campo presente coincide.
 */
export const UsageRuleSchema = z.strictObject({
  tracks: z.optional(z.array(z.enum(TRACK_IDS))),
  /** Pines del header, tal como los nombra la placa ("0", "48"). */
  pins: z.optional(z.array(z.string())),
  lessons: z.optional(z.array(z.string())),
  /**
   * Lecciones que compilan y flashean firmware (un comando `-e <env>`), en su comando principal o
   * en el de alguna variante. "main": solo el comando principal.
   */
  firmware: z.optional(z.union([z.boolean(), z.literal("main")])),
  /** Lecciones que usan el USB (monitor serie). */
  usb: z.optional(z.boolean()),
  /** Lecciones que usan el botón BOOT. */
  boot: z.optional(z.boolean()),
  /** Cualquier pin del header excepto estos (p. ej. el LED RGB integrado). */
  anyPinExcept: z.optional(z.array(z.string())),
});
