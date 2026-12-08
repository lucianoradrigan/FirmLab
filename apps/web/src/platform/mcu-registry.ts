// Every MCU pack in packs/mcus/<id>/mcu.json, validated once at start-up. A board (a pack or a
// kit) names its MCU by id; a kit's pins are checked against the pack's pin list.
import { type McuPack, McuPackSchema } from "@embedded-ia/pack-schema/mcu";
import * as z from "zod/mini";

const PACKS = import.meta.glob<unknown>("../../../../packs/mcus/*/mcu.json", { eager: true, import: "default" });

export function loadMcus(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, McuPack> {
  const mcus = new Map<string, McuPack>();
  for (const [path, json] of Object.entries(packs)) {
    const parsed = McuPackSchema.safeParse(json);
    if (!parsed.success) throw new Error(`Invalid MCU pack ${path}:\n${z.prettifyError(parsed.error)}`);
    mcus.set(parsed.data.id, parsed.data);
  }
  return mcus;
}

export const MCUS = loadMcus(PACKS);
