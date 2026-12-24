// Línea T, T2c.3: Colegio's LiPo kit, for motors only and only where the course or the teacher allows
// it. What must be there before «Try it» runs, and the PWM limit of a motor on a full pack.
import { CELL, dutyLimit } from "@firmlab/sim-core/systems";
import type { LipoCells } from "@/content/colegio/projects";
import type { BenchWarning } from "@/domain/bench/connect";
import type { ProjectState } from "@/domain/integration";
import { catalog } from "@/platform/module-registry";
import { HOLDER } from "./power";

/** The four parts of the kit, and an adult. */
export const KIT = ["protection", "fuse", "switch", "connector", "adult"] as const;
export type KitItem = (typeof KIT)[number];

export const missing = (have: ReadonlySet<KitItem>): readonly KitItem[] => KIT.filter((k) => !have.has(k));

/** The pack's positive on the board or on GND: the bench's own warnings that stop «Try it». */
export const packMiswired = (warnings: readonly BenchWarning[]): boolean => warnings.some((w) => w.kind === "batteryToBoard" || w.kind === "batteryShort");

/** The volts of the project's motor and of the full pack, and the PWM's limit (0…1). */
export function motorLimit(cells: LipoCells): { readonly rated: number; readonly full: number; readonly nominal: number; readonly duty: number } {
  const rated = catalog.module("dc-motor")?.load?.motor?.rated ?? 6;
  const round = (v: number) => Math.round(v * 10) / 10;
  const full = round(cells * CELL.full);
  return { rated, full, nominal: round(cells * CELL.nominal), duty: dutyLimit(rated, full) };
}

/** The project with the kit's pack in the holder's place: the same id, so the bench keeps its wires. */
export const withPack = (state: ProjectState, cells: LipoCells): ProjectState => ({
  ...state,
  parts: (state.parts ?? []).map((p) => (p.module === HOLDER ? { ...p, module: `lipo-${cells}s` } : p)),
});
