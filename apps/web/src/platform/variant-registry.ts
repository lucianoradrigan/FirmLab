// Etapa 22: las variantes de framework (packs/firmware/variants.json), validadas una vez al
// arrancar. Las lee el selector de framework de las lecciones (features/lesson/FrameworkSwitch).
import { type VariantsPack, VariantsPackSchema } from "@firmlab/pack-schema/variants";
import * as z from "zod/mini";
import json from "../../../../packs/firmware/variants.json";

export function loadVariants(raw: unknown): VariantsPack {
  const parsed = VariantsPackSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Invalid packs/firmware/variants.json:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

export const VARIANTS: VariantsPack = loadVariants(json);
