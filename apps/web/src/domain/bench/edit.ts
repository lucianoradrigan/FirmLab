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

/** Where an item's first leg is from its middle (mm), turned: the pointer holds the item by its middle. */
function firstLegOffset(fp: Footprint, rot: number): readonly [number, number] {
  const xs = fp.pins.map((p) => p.at[0]);
  const zs = fp.pins.map((p) => p.at[2]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const first = fp.pins[0];
  if (!first) return [0, 0];
  const px = first.at[0] - cx;
  const pz = first.at[2] - cz;
  const r = ((rot % 4) + 4) % 4;
  return r === 0 ? [px, pz] : r === 1 ? [pz, -px] : r === 2 ? [-px, -pz] : [-pz, px];
}

/** The hole an item's first leg would take for a point (mm) under the pointer, its turn given. */
export function anchorFor(grid: Grid, fp: Footprint, rot: number, x: number, z: number): string | null {
  if (!fp.pins[0]) return null;
  const [ox, oz] = firstLegOffset(fp, rot);
  if (!fp.bendable) return nearestHole(grid, x + ox, z + oz, 2.54);
  // Etapa 28.1.7: a part whose leads bend (a resistor from a row to the rail, half a pitch off)
  // takes the nearest first hole from which every lead reaches a hole, so dropping it where its
  // ghost shows works; a hole that leaves a lead in the air only if there is none.
  const near = [...grid.holes]
    .map(([name, [hx, hz]]) => ({ name, d: (hx - x - ox) ** 2 + (hz - z - oz) ** 2 }))
    .filter((h) => h.d < 2.54 * 2.54)
    .sort((a, b) => a.d - b.d);
  const reaches = (hole: string) => legSpots({ id: "drop", at: { hole }, rot }, fp, grid).every((l) => l.hole !== null);
  return near.find((h) => reaches(h.name))?.name ?? near[0]?.name ?? null;
}

/**
 * Etapa 28.1.7: where a part dragged to a point (mm) goes, and turned how. Over the blue ghost of
 * the same part (or a resistor of the same value): exactly where the ghost is, or turned as it is on
 * the nearest free holes when the student took one of its holes. Otherwise the turn the student
 * chose if it fits there, or the first other turn that does (a tablet has no R key); the chosen
 * turn, not fitting, if none does.
 */
export function dropSpot(bench: Bench, ctx: BenchCtx, item: BenchItem, fp: Footprint, rot: number, x: number, z: number, ghost: Bench | null): { at: string | null; rot: number } {
  for (const g of ghost?.items ?? []) {
    if (!("hole" in g.at) || (g.part ?? null) !== (item.part ?? null) || g.ohms !== item.ohms) continue;
    const legs = legSpots(g, fp, ctx.grid);
    const xs = legs.map((l) => l.at[0]);
    const zs = legs.map((l) => l.at[2]);
    const pad = 2;
    if (x < Math.min(...xs) - pad || x > Math.max(...xs) + pad || z < Math.min(...zs) - pad || z > Math.max(...zs) + pad) continue;
    if (fitOf(bench, ctx, { ...item, at: g.at, rot: g.rot }, fp).ok) return { at: g.at.hole, rot: g.rot };
    // one of its holes is taken: holes nearby that connect the same (the same column, the same rail)
    const want = legs.map((l) => holeGroup(l.hole));
    for (const hole of holesNear(ctx.grid, fp, g.rot, x, z)) {
      const moved = { ...item, at: { hole }, rot: g.rot };
      const same = legSpots(moved, fp, ctx.grid).every((l, i) => holeGroup(l.hole) === want[i]);
      if (same && fitOf(bench, ctx, moved, fp).ok) return { at: hole, rot: g.rot };
    }
    // none: where the ghost is, shown red with the reason (better than a spot that connects wrong)
    return { at: g.at.hole, rot: g.rot };
  }
  for (const turn of [0, 1, 3, 2]) {
    const r = (rot + turn) % 4;
    // a part whose leads bend may shift to the next free column; a rigid one stays under the pointer
    const holes = fp.bendable ? holesNear(ctx.grid, fp, r, x, z) : [anchorFor(ctx.grid, fp, r, x, z)];
    for (const hole of holes) if (hole && fitOf(bench, ctx, { ...item, at: { hole }, rot: r }, fp).ok) return { at: hole, rot: r };
  }
  return { at: anchorFor(ctx.grid, fp, rot, x, z), rot };
}

/** What a hole connects to on the breadboard: its five-hole column, or its rail. */
function holeGroup(hole: string | null): string | null {
  if (!hole) return null;
  const rail = /^([TB][+-])/.exec(hole);
  if (rail) return rail[1]!;
  const rc = /^([a-j])(\d+)$/.exec(hole);
  return rc ? `${rc[1]! <= "e" ? "L" : "R"}${rc[2]}` : hole;
}

/** The holes for an item's first leg within a pitch of where the pointer puts it, nearest first. */
function holesNear(grid: Grid, fp: Footprint, rot: number, x: number, z: number): string[] {
  const [ox, oz] = firstLegOffset(fp, rot);
  const reach = 2.6;
  return [...grid.holes]
    .map(([name, [hx, hz]]) => ({ name, d: (hx - x - ox) ** 2 + (hz - z - oz) ** 2 }))
    .filter((h) => h.d <= reach * reach)
    .sort((a, b) => a.d - b.d)
    .map((h) => h.name);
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
