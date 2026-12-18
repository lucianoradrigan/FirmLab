// Every project part in packs/components/<id>/module.json (Etapa 13.6), validated once at start-up.
import { type ModulePack, ModulePackSchema } from "@firmlab/pack-schema/module";
import * as z from "zod/mini";
import type { Catalog } from "@/domain/project-wiring";
import { getBoard } from "./board-registry";
import { MCUS } from "./mcu-registry";
import { onboardLeds } from "./onboard-sensors";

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

export const MODULES = loadModules(PACKS);

/** The parts in the order the picker lists them: inputs, sensors, actuators, displays; by name inside. */
export const moduleList = (): readonly ModulePack[] => {
  const order = ["input", "sensor", "actuator", "display", "peripheral"];
  return [...MODULES.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.name.localeCompare(b.name));
};

/** The catalogue the project checks run against: the course's boards and the student's own. */
export const catalog: Catalog = {
  board: getBoard,
  mcu: (id) => MCUS.get(id),
  module: (id) => MODULES.get(id),
  onboardLeds,
};
