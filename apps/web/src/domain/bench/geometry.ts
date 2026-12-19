import type { BenchAt, BenchItem, BreadboardId } from "./model";

// Etapa 28B.1: the bench's geometry, in millimetres, in the bench's frame: x to the right, y up, z
// towards the viewer; the breadboard's base centred at the origin, the board to its left. Pure: the
// breadboards' grids and the parts' footprints come in as data (packs/bench, read by
// platform/bench-registry.ts), so the tests and the 2D view use exactly what the 3D one does.

export type V3 = readonly [number, number, number];

/** A breadboard's grid, from its model's root extras (packs/bench/protoboards/<id>.json), in mm. */
export interface Grid {
  readonly id: BreadboardId;
  readonly top: number;
  readonly pitch: number;
  readonly rows: readonly string[];
  readonly columns: number;
  readonly channelZ: number;
  /** Hole name → (x, z) on the top face. */
  readonly holes: ReadonlyMap<string, readonly [number, number]>;
  /** Hole name → the id of the group of holes joined inside the breadboard. */
  readonly group: ReadonlyMap<string, string>;
  readonly groups: ReadonlyMap<string, readonly string[]>;
  readonly rails: readonly { readonly id: string; readonly sign: "+" | "-"; readonly side: "top" | "bottom"; readonly z: number; readonly columns: readonly number[] }[];
  /** Spot → hole, to snap a leg: the key is the rounded position (0.1 mm). */
  readonly at: ReadonlyMap<string, string>;
}

interface GridJson {
  alto: number;
  paso: number;
  filas: string[];
  columnas: number;
  canaleta: { z: number };
  agujeros: Record<string, [number, number]>;
  conexiones: { id: string; agujeros: string[] }[];
  rieles: { id: string; signo: string; lado: string; z: number; columnas: number[] }[];
}

const key = (x: number, z: number) => `${Math.round(x * 10)}|${Math.round(z * 10)}`;

export function readGrid(id: BreadboardId, json: unknown): Grid {
  const j = json as GridJson;
  const mm = (v: number) => Math.round(v * 1e5) / 100;
  const holes = new Map<string, readonly [number, number]>();
  const at = new Map<string, string>();
  for (const [name, [x, z]] of Object.entries(j.agujeros)) {
    holes.set(name, [mm(x), mm(z)]);
    at.set(key(mm(x), mm(z)), name);
  }
  const group = new Map<string, string>();
  const groups = new Map<string, readonly string[]>();
  for (const g of j.conexiones) {
    groups.set(g.id, g.agujeros);
    for (const h of g.agujeros) group.set(h, g.id);
  }
  return {
    id,
    top: mm(j.alto),
    pitch: mm(j.paso),
    rows: j.filas,
    columns: j.columnas,
    channelZ: mm(j.canaleta.z),
    holes,
    group,
    groups,
    rails: j.rieles.map((r) => ({ id: r.id, sign: r.signo === "+" ? "+" : "-", side: r.lado === "arriba" ? "top" : "bottom", z: mm(r.z), columns: r.columnas })),
    at,
  };
}

export const holeAt = (g: Grid, x: number, z: number): string | undefined => g.at.get(key(x, z));
/** A main-area hole's row letter and column (rails: null). */
export function holeRowCol(name: string): { row: string; col: number } | null {
  const m = /^([a-j])(\d+)$/.exec(name);
  return m ? { row: m[1]!, col: Number(m[2]) } : null;
}

/** A part's legs and size, from its model (packs/bench/parts.json) or a stand-in made in code. */
export interface Footprint {
  readonly model: string;
  /** Plugs into a breadboard (its leg tips under its base); otherwise it lies on the table. */
  readonly breadboard: boolean;
  /** Leg tips in the part's frame (mm), in the model's order: the first is the one placed in a hole. */
  readonly pins: readonly { readonly name: string; readonly at: V3 }[];
  readonly size: V3;
  /** Legs joined inside the part (a button's pairs). */
  readonly joined?: readonly (readonly string[])[];
  /** A stand-in made in code (no model for this part yet). */
  readonly standIn?: boolean;
  /**
   * Etapa 28.1.2: axial leads that bend (a resistor): a leg after the first lands in the nearest hole
   * within half a pitch, as a real one is bent into a rail that sits off the rows' pitch.
   */
  readonly bendable?: boolean;
}

/** How far a bendable lead reaches for a hole (mm): half a pitch. */
const BEND_MM = 1.3;

function nearHole(g: Grid, x: number, z: number): string | undefined {
  let best: string | undefined;
  let bd = BEND_MM ** 2 + 1e-6;
  for (const [name, [hx, hz]] of g.holes) {
    const d = (hx - x) ** 2 + (hz - z) ** 2;
    if (d < bd) {
      bd = d;
      best = name;
    }
  }
  return best;
}

/** A quarter-turn rotation about y, as three.js turns an object by rotation.y = rot · π/2. */
export function turn(rot: number, x: number, z: number): readonly [number, number] {
  const r = ((rot % 4) + 4) % 4;
  if (r === 0) return [x, z];
  if (r === 1) return [z, -x];
  if (r === 2) return [-x, -z];
  return [-z, x];
}

/** Where the board sits on the bench: its board frame's origin (mm), to the left of the breadboard. */
export const BOARD_AT: V3 = [-131, 2, -4];
/** How far in front of the breadboard the loose parts line up (mm, z of their back edge). */
export const TABLE_Z = 40;

/** The item's origin on the bench (mm) and its turn, from where it sits. */
export function itemOrigin(item: { at: BenchAt; rot: number }, fp: Footprint, grid: Grid): { origin: V3; ok: boolean } {
  if ("table" in item.at) {
    const lift = Math.max(0, -Math.min(0, ...fp.pins.map((p) => p.at[1])));
    return { origin: [item.at.table[0], lift, item.at.table[1]], ok: true };
  }
  const hole = grid.holes.get(item.at.hole);
  const first = fp.pins[0];
  if (!hole || !first) return { origin: [0, grid.top, 0], ok: false };
  const [dx, dz] = turn(item.rot, first.at[0], first.at[2]);
  return { origin: [hole[0] - dx, grid.top, hole[1] - dz], ok: true };
}

/** Each leg's tip on the bench (mm) and the hole it lands in, if the item is plugged. */
export function legSpots(item: BenchItem, fp: Footprint, grid: Grid): { name: string; at: V3; hole: string | null }[] {
  const { origin } = itemOrigin(item, fp, grid);
  const plugged = "hole" in item.at;
  return fp.pins.map((p, i) => {
    const [dx, dz] = turn(item.rot, p.at[0], p.at[2]);
    let x = origin[0] + dx;
    let z = origin[2] + dz;
    let hole = plugged ? holeAt(grid, x, z) : undefined;
    if (plugged && !hole && fp.bendable && i > 0) {
      hole = nearHole(grid, x, z);
      if (hole) [x, z] = grid.holes.get(hole)!;
    }
    return { name: p.name, at: [x, plugged ? grid.top : origin[1] + p.at[1], z] as V3, hole: plugged ? (hole ?? null) : null };
  });
}
