import type { BoardKit, KitPin } from "@firmlab/pack-schema/kit";
import { HEADER_TOP } from "../assembly/assembly";
import { type BenchCtx, benchGraph, endNode } from "./connect";
import { BOARD_AT, type Footprint, type Grid, holeRowCol, legSpots, type V3 } from "./geometry";
import type { Bench, BenchEnd, BenchItem, BenchWire, WireColor } from "./model";

// Etapa 28B.3: what the student does on the bench, without drawing it: where the board's pins are,
// whether a part fits where it is dropped, placing, moving and deleting it (its wires follow), and a
// new wire's colour. Every edit returns a new bench; the page keeps the history.

/** Each header pin of the board on the bench (mm, at the top of its header), by `<header>:<position>`. */
export function boardPinSpots(kit: { readonly kit: BoardKit; readonly pins: readonly KitPin[] }): Map<string, V3> {
  const out = new Map<string, V3>();
  const d = kit.kit.dimensions;
  const w = d?.width ?? 60;
  const h = d?.height ?? 30;
  for (const p of kit.pins) {
    const header = kit.kit.headers.find((x) => x.id === p.header);
    if (!header?.position) continue;
    const along = (p.col ?? p.position) - 1;
    const across = (p.row ?? 1) - 1;
    const run = header.side === "top" || header.side === "bottom";
    const x = header.position.x + (run ? along : across) * header.pitch_mm;
    const y = header.position.y + (run ? across : along) * header.pitch_mm;
    out.set(`${p.header}:${p.position}`, [BOARD_AT[0] + x - w / 2, BOARD_AT[1] + HEADER_TOP, BOARD_AT[2] + y - h / 2]);
  }
  return out;
}

export type FitProblem = "off" | "channel" | "taken";

export interface Fit {
  readonly ok: boolean;
  /** Each leg's hole (null: off the grid). */
  readonly legs: readonly { readonly name: string; readonly at: V3; readonly hole: string | null }[];
  readonly problems: readonly FitProblem[];
}

/** The holes taken by everything on the bench but one item. */
function takenHoles(bench: Bench, ctx: BenchCtx, except?: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const item of bench.items) {
    if (item.id === except || !("hole" in item.at)) continue;
    const fp = ctx.footprint(item);
    if (fp) for (const s of legSpots(item, fp, ctx.grid)) if (s.hole) out.set(s.hole, item.id);
  }
  for (const w of bench.wires) for (const e of [w.a, w.b]) if ("hole" in e) out.set(e.hole, w.id);
  return out;
}

/** Whether an item fits where it would go: every leg in a free hole, none across the channel (but a button's). */
export function fitOf(bench: Bench, ctx: BenchCtx, item: BenchItem, fp: Footprint): Fit {
  const legs = legSpots(item, fp, ctx.grid);
  if (!("hole" in item.at)) return { ok: true, legs, problems: [] };
  const problems = new Set<FitProblem>();
  const taken = takenHoles(bench, ctx, item.id);
  for (const s of legs) {
    if (!s.hole) problems.add("off");
    else if (taken.has(s.hole)) problems.add("taken");
  }
  const sides = new Set(legs.map((s) => Math.sign(s.at[2] - ctx.grid.channelZ)));
  if (sides.size > 1 && !fp.joined) problems.add("channel");
  return { ok: problems.size === 0, legs, problems: [...problems] };
}

/** The hole an item's first leg would take for a point (mm) under the pointer, its turn given. */
export function anchorFor(grid: Grid, fp: Footprint, rot: number, x: number, z: number): string | null {
  // The pointer holds the item by its middle: the first leg is offset from it.
  const xs = fp.pins.map((p) => p.at[0]);
  const zs = fp.pins.map((p) => p.at[2]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const first = fp.pins[0];
  if (!first) return null;
  const turnOf = (px: number, pz: number): readonly [number, number] => {
    const r = ((rot % 4) + 4) % 4;
    return r === 0 ? [px, pz] : r === 1 ? [pz, -px] : r === 2 ? [-px, -pz] : [-pz, px];
  };
  const [ox, oz] = turnOf(first.at[0] - cx, first.at[2] - cz);
  return nearestHole(grid, x + ox, z + oz, 2.54);
}

/** The hole nearest a point (mm), within a distance. */
export function nearestHole(grid: Grid, x: number, z: number, within = 1.6): string | null {
  let best: string | null = null;
  let bestD = within * within;
  for (const [name, [hx, hz]] of grid.holes) {
    const d = (hx - x) ** 2 + (hz - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = name;
    }
  }
  return best;
}

const owner = (id: string) => id.split("~")[0]!;

export function newItemId(bench: Bench, base: string): string {
  if (!bench.items.some((i) => i.id === base)) return base;
  for (let n = 2; ; n++) if (!bench.items.some((i) => i.id === `${base}-${n}`)) return `${base}-${n}`;
}

export function newWireId(bench: Bench): string {
  for (let n = bench.wires.length + 1; ; n++) if (!bench.wires.some((w) => w.id === `w${n}`)) return `w${n}`;
}

export function placeItem(bench: Bench, item: BenchItem): Bench {
  return { ...bench, items: [...bench.items.filter((i) => i.id !== item.id), item] };
}

/**
 * The item moved (or turned). Wires whose end sits in a group only this item's legs use move with
 * it, by the same number of columns, when the item moves along the breadboard without turning.
 */
export function moveItem(bench: Bench, ctx: BenchCtx, id: string, at: BenchItem["at"], rot: number): Bench {
  const item = bench.items.find((i) => i.id === id);
  if (!item) return bench;
  const fp = ctx.footprint(item);
  const moved: BenchItem = { ...item, at, rot };
  let wires = bench.wires;
  if (fp && "hole" in item.at && "hole" in at && rot === item.rot) {
    const a = holeRowCol(item.at.hole);
    const b = holeRowCol(at.hole);
    const sameHalf = a && b && "abcde".includes(a.row) === "abcde".includes(b.row) && a.row.length === 1 && b.row.length === 1;
    if (a && b && sameHalf && a.col !== b.col) {
      const dc = b.col - a.col;
      const others = new Set<string>();
      for (const o of bench.items)
        if (o.id !== id && "hole" in o.at) {
          const ofp = ctx.footprint(o);
          if (ofp) for (const s of legSpots(o, ofp, ctx.grid)) if (s.hole) others.add(ctx.grid.group.get(s.hole) ?? "");
        }
      const mine = new Set(legSpots(item, fp, ctx.grid).flatMap((s) => (s.hole ? [ctx.grid.group.get(s.hole)!] : [])).filter((g) => !others.has(g)));
      const shift = (e: BenchEnd): BenchEnd => {
        if (!("hole" in e) || !mine.has(ctx.grid.group.get(e.hole) ?? "")) return e;
        const rc = holeRowCol(e.hole);
        const to = rc ? `${rc.row}${rc.col + dc}` : null;
        return to && ctx.grid.holes.has(to) ? { hole: to } : e;
      };
      wires = wires.map((w) => ({ ...w, a: shift(w.a), b: shift(w.b) }));
    }
  }
  return { ...bench, items: bench.items.map((i) => (i.id === id ? moved : i)), wires };
}

/** The item goes away with the wires that end on its own legs (wires in holes stay: they are the student's). */
export function deleteItem(bench: Bench, id: string): Bench {
  return {
    ...bench,
    items: bench.items.filter((i) => i.id !== id),
    wires: bench.wires.filter((w) => ![w.a, w.b].some((e) => "item" in e && e.item === id)),
  };
}

export function deleteWire(bench: Bench, id: string): Bench {
  return { ...bench, wires: bench.wires.filter((w) => w.id !== id) };
}

const SIGNALS: readonly WireColor[] = ["yellow", "green", "blue", "orange", "purple", "white"];

/** A new wire's colour: red if it reaches a supply, black for ground, else the next signal colour. */
export function wireColorFor(bench: Bench, ctx: BenchCtx, a: BenchEnd, b: BenchEnd): WireColor {
  const g = benchGraph(bench, ctx);
  const nodes = [a, b].flatMap((e) => {
    const k = endNode(e, ctx);
    return k ? g.net(k) : [];
  });
  const supply = new Set(ctx.boardPins.filter((p) => p.kind === "power").map((p) => `b:${p.node}`));
  if (nodes.includes("b:GND")) return "black";
  if (nodes.some((n) => supply.has(n))) return "red";
  for (const e of [a, b]) if ("hole" in e) {
    const rail = ctx.grid.rails.find((r) => e.hole.startsWith(r.id));
    if (rail) return rail.sign === "+" ? "red" : "black";
  }
  const used = bench.wires.filter((w) => w.color !== "red" && w.color !== "black").length;
  return SIGNALS[used % SIGNALS.length]!;
}

export function addWire(bench: Bench, ctx: BenchCtx, a: BenchEnd, b: BenchEnd): { bench: Bench; wire: BenchWire } | null {
  const ka = endNode(a, ctx);
  const kb = endNode(b, ctx);
  if (!ka || !kb || JSON.stringify(a) === JSON.stringify(b)) return null;
  const wire: BenchWire = { id: newWireId(bench), a, b, color: wireColorFor(bench, ctx, a, b) };
  return { bench: { ...bench, wires: [...bench.wires, wire] }, wire };
}

/** The items placed for a part (its own and its resistors, by id) and the wires that belong to it. */
export const ownedBy = (bench: Bench, part: string) => ({
  items: bench.items.filter((i) => (i.part ?? owner(i.id)) === part),
  wires: bench.wires.filter((w) => owner(w.id) === part),
});

/** Everything on the bench joined to an end (its whole net), as node keys. */
export function netOf(bench: Bench, ctx: BenchCtx, key: string): readonly string[] {
  return benchGraph(bench, ctx).net(key);
}
