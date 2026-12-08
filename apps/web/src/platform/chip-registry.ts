// The chip content of every microcontroller pack (packs/mcus/<mcu>/chip.json), validated on load.
// Imported only by content/chip (its own lazy chunk), so the chip data never weighs on the first load.
import { ChipContentSchema } from "@embedded-ia/pack-schema/chip";
import * as z from "zod/mini";
import type { ChipContent } from "@/content/chip";

const PACKS = import.meta.glob<unknown>("../../../../packs/mcus/*/chip.json", {
  eager: true,
  import: "default",
});

export function loadChips(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, ChipContent> {
  const chips = new Map<string, ChipContent>();
  for (const [path, json] of Object.entries(packs)) {
    const parsed = ChipContentSchema.safeParse(json);
    if (!parsed.success) throw new Error(`Invalid chip pack ${path}:\n${z.prettifyError(parsed.error)}`);
    const mcu = /\/mcus\/([^/]+)\/chip\.json$/.exec(path)?.[1];
    if (!mcu) throw new Error(`Chip pack outside packs/mcus/<mcu>/: ${path}`);
    const { $schema: _schema, ...content } = parsed.data;
    chips.set(mcu, content);
  }
  return chips;
}

export const CHIPS = loadChips(PACKS);

export function chipFor(mcu: string): ChipContent {
  const chip = CHIPS.get(mcu);
  if (!chip) throw new Error(`No chip pack for "${mcu}" (expected packs/mcus/${mcu}/chip.json)`);
  return chip;
}
