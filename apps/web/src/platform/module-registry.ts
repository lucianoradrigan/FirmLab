// Every project part in packs/components/<id>/module.json (Etapa 13.6), validated once at start-up.
import { type ModulePack, ModulePackSchema } from "@firmlab/pack-schema/module";
import * as z from "zod/mini";
import type { Catalog } from "@/domain/project-wiring";
import { getBoard } from "./board-registry";
import { MCUS } from "./mcu-registry";
import { onboardLeds } from "./onboard-sensors";
import { initUserParts, userParts } from "./user-parts";

const PACKS = import.meta.glob<unknown>("../../../../packs/components/*/module.json", { eager: true, import: "default" });

export function loadModules(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, ModulePack> {
  const modules = new Map<string, ModulePack>();
  for (const [path, json] of Object.entries(packs)) {
    const parsed = ModulePackSchema.safeParse(json);
    if (!parsed.success) throw new Error(`Invalid part ${path}:\n${z.prettifyError(parsed.error)}`);
    modules.set(parsed.data.id, parsed.data);
  }
  return modules;
}

/** The course's parts (packs/components). */
export const MODULES = loadModules(PACKS);
initUserParts(new Set(MODULES.keys()));

/** A part by id: the course's, or one added from the platform (#/parts/new). */
export const getModule = (id: string): ModulePack | undefined => MODULES.get(id) ?? userParts.get().parts.get(id);

/** Whether a part was added from the platform (not one of the course's packs). */
export const isUserPart = (id: string): boolean => !MODULES.has(id) && userParts.get().parts.has(id);

const ORDER = ["input", "sensor", "actuator", "display", "peripheral", "power"];
let listed: { readonly from: object; readonly list: readonly ModulePack[] } = { from: {}, list: [] };

/**
 * The parts in the order the picker lists them: inputs, sensors, actuators, displays; by name
 * inside; the course's and the added ones together (screens that list them use useUserParts() to
 * re-render when the added ones arrive).
 */
export const moduleList = (): readonly ModulePack[] => {
  const added = userParts.get();
  if (listed.from !== added)
    listed = {
      from: added,
      list: [...MODULES.values(), ...added.parts.values()].sort(
        (a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.name.localeCompare(b.name),
      ),
    };
  return listed.list;
};

/** The catalogue the project checks run against: the course's boards and the student's own. */
export const catalog: Catalog = {
  board: getBoard,
  mcu: (id) => MCUS.get(id),
  module: getModule,
  onboardLeds,
};
