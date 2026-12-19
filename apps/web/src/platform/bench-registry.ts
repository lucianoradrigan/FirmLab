// Etapa 28B.1: the bench's data, from packs/bench (installed from the 28A workshop by
// tools/models/instalar-piezas.ts): each model's facts (legs, moving and glowing nodes, size), the
// breadboards' grids and the files' URLs. A part with no model gets a stand-in made here with the same
// contract: a small module with its legs in a row on the 2.54 mm grid.
import { type BenchCtx, boardPinsOf } from "@/domain/bench/connect";
import { type Footprint, type Grid, readGrid, type V3 } from "@/domain/bench/geometry";
import type { Bench, BenchItem, BreadboardId } from "@/domain/bench/model";
import { legsOf, OWN_PINS } from "@/domain/bench/pins";
import type { Part, ProjectState } from "@/domain/integration";
import { kitOf } from "./board-registry";
import { MODULES } from "./module-registry";

interface ModelFacts {
  readonly base: string;
  readonly module: string | null;
  readonly name: string;
  readonly breadboard: boolean;
  readonly size: V3;
  readonly triangles: number;
  readonly bytes: number;
  readonly pins: Readonly<Record<string, V3>>;
  readonly emit: Readonly<Record<string, string | null>>;
  readonly anim: Readonly<Record<string, { axis: "x" | "y" | "z"; min: number; max: number; unit: "grados" | "m"; at: V3 }>>;
  readonly screen: readonly string[];
  readonly extras: Readonly<Record<string, unknown>>;
  readonly status: string;
}

const PARTS = import.meta.glob<{ parts: Record<string, ModelFacts> }>("../../../../packs/bench/parts.json", { eager: true, import: "default" });
const GRIDS = import.meta.glob<unknown>("../../../../packs/bench/protoboards/*.json", { eager: true, import: "default" });
const FILES = import.meta.glob<string>("../../../../packs/bench/models/*", { eager: true, query: "?url", import: "default" });

export const MODELS: ReadonlyMap<string, ModelFacts> = new Map(Object.entries(Object.values(PARTS)[0]?.parts ?? {}));

const grids = new Map<BreadboardId, Grid>();
export function gridOf(id: BreadboardId): Grid {
  let g = grids.get(id);
  if (!g) {
    const json = GRIDS[`../../../../packs/bench/protoboards/${id}.json`];
    if (!json) throw new Error(`no grid for ${id} in packs/bench/protoboards`);
    g = readGrid(id, json);
    grids.set(id, g);
  }
  return g;
}

export const modelUrl = (model: string): string | undefined => FILES[`../../../../packs/bench/models/${model}.glb`];
export const imageUrl = (model: string): string | undefined => FILES[`../../../../packs/bench/models/${model}.png`];

/** A module's signal names (module.json). */
export const signalsOf = (module: string): readonly string[] => MODULES.get(module)?.signals.map((s) => s.name) ?? [];

/** The model that draws a resistor of this value (the bands of other values are painted on it). */
export function resistorModel(ohms: number): string {
  if (ohms === 1000 && MODELS.has("resistor-1k")) return "resistor-1k";
  if (ohms === 10000 && MODELS.has("resistor-10k")) return "resistor-10k";
  return "resistor";
}

/** The model of a project part (an LED by its colour), or null: it needs a stand-in. */
export function partModel(part: Pick<Part, "module"> & Partial<Pick<Part, "options">>): string | null {
  if (part.module === "led") {
    const c = part.options?.color ?? "red";
    const id = c === "red" ? "led" : `led-${c}`;
    return MODELS.has(id) ? id : "led";
  }
  return MODELS.has(part.module) ? part.module : null;
}

const footprints = new Map<string, Footprint>();

function fromModel(model: string): Footprint {
  const m = MODELS.get(model)!;
  const joined = m.extras["unidos_por_dentro"] as string[][] | undefined;
  return {
    model,
    breadboard: m.breadboard,
    // The first leg (the one placed in a hole) is the leftmost, then the backmost: the model's order
    // is alphabetical.
    pins: Object.entries(m.pins)
      .map(([name, at]) => ({ name, at }))
      .sort((a, b) => a.at[0] - b.at[0] || a.at[2] - b.at[2] || a.name.localeCompare(b.name)),
    size: m.size,
    ...(joined ? { joined } : {}),
  };
}

/** A stand-in for a part with no model: a small board with its legs in a row (2.54 mm). */
export function standIn(module: string): Footprint {
  const own = OWN_PINS[module];
  const legs = own ? own.required : legsOf(module, signalsOf(module)).required;
  const n = Math.max(1, legs.length);
  return {
    model: `stand-in:${module}`,
    breadboard: true,
    pins: legs.map((name, i) => ({ name, at: [Math.round((i - (n - 1) / 2) * 254) / 100, -6, 0] as V3 })),
    size: [n * 2.54 + 4, 9, 12],
    standIn: true,
  };
}

export function footprintOfModel(model: string | null, module: string): Footprint {
  const key = model ?? `stand-in:${module}`;
  let fp = footprints.get(key);
  if (!fp) {
    fp = model && MODELS.has(model) ? fromModel(model) : standIn(module);
    footprints.set(key, fp);
  }
  return fp;
}

/** The bench's context for a project with one board that has its header pins listed; else null. */
export function benchContext(state: ProjectState, bench: Pick<Bench, "breadboard">): BenchCtx | null {
  const board = state.boards[0];
  const kit = board && state.boards.length === 1 ? kitOf(board) : undefined;
  if (!kit) return null;
  const grid = gridOf(bench.breadboard);
  const parts = new Map((state.parts ?? []).map((p) => [p.id, p]));
  const boardPins = boardPinsOf(kit);
  return {
    grid,
    boardPins,
    footprint(item: BenchItem): Footprint | null {
      if (item.ohms !== undefined) {
        const fp = footprintOfModel(resistorModel(item.ohms), "resistor");
        return fp ? { ...fp, bendable: true } : fp;
      }
      // a kit part dragged from the drawer, before the page adds it to the project
      if (item.part?.startsWith("~new:")) {
        const module = item.part.slice(5);
        return footprintOfModel(partModel({ module }), module);
      }
      const part = item.part ? parts.get(item.part) : undefined;
      return part ? footprintOfModel(partModel(part), part.module) : null;
    },
  };
}
