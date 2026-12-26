import { CircuitChipsSchema, type CircuitPack, CircuitSchema } from "@firmlab/pack-schema/circuit";
import { type ChipOf, moduleChip } from "@/domain/circuit/circuit";
import chips from "../../../../packs/circuits/parts.json";
import { MODULES } from "./module-registry";

// Línea P, P4: the chips of the circuits (packs/circuits/parts.json) and the circuits themselves, one
// file each, loaded when a page asks for one.

const CHIPS = CircuitChipsSchema.parse(chips);
export const chipOf: ChipOf = (id) => (id.startsWith("module:") ? moduleChip(MODULES.get(id.slice("module:".length))) : CHIPS[id]);

const PACKS = import.meta.glob<unknown>(["../../../../packs/circuits/*.json", "!../../../../packs/circuits/parts.json"], { import: "default" });
const idOf = (path: string) => path.replace(/^.*\//, "").replace(/\.json$/, "");
export const circuitIds = Object.keys(PACKS).map(idOf).sort();

export async function loadCircuit(id: string): Promise<CircuitPack> {
  const entry = Object.entries(PACKS).find(([path]) => idOf(path) === id);
  if (!entry) throw new Error(`no circuit ${id}`);
  return CircuitSchema.parse(await entry[1]());
}
