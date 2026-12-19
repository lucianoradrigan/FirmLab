import type { BoardKit, KitPin } from "@firmlab/pack-schema/kit";
import type { Part, ProjectState } from "../integration";
import { mcuPinOf } from "../project-wiring";
import { type Footprint, type Grid, legSpots } from "./geometry";
import type { Bench, BenchEnd, BenchItem } from "./model";
import { NO_LEG, supplyPins } from "./pins";

// Etapa 28B.1: what the bench connects. Every hole group of the breadboard, every board header pin and
// every leg of a part is a node; a leg in a hole joins its group, a wire joins its two ends, a
// button's legs join their pair. From that, the parts' pins (benchPins: which board pin each signal
// reaches, directly or through a resistor the student placed) and the bench's own warnings
// (benchChecks). Pure and deterministic.

export interface BoardPin {
  /** `<header>:<position>`, the wire end's id. */
  readonly id: string;
  readonly label: string;
  readonly kind: "power" | "gnd" | "io" | "other";
  /** The electrical node: the MCU pin for an I/O, the rail's name (5V, 3V3, GND, VIN) for power. */
  readonly node: string;
  readonly volts?: number;
  readonly header: string;
}

const railName = (label: string) => label.toUpperCase().replace(/^3\.3V$/, "3V3").replace(/^\+/, "");

/** The board's header pins a wire can reach (not a programming header such as the Uno's ICSP). */
export function boardPinsOf(kit: { readonly kit: BoardKit; readonly pins: readonly KitPin[] }): BoardPin[] {
  return kit.pins
    .filter((p) => !/ICSP|SWD|JTAG/i.test(p.header))
    .map((p) => {
      const kind = p.type === "gnd" ? "gnd" : p.type === "power" ? "power" : p.type === "io" ? "io" : "other";
      const node = kind === "gnd" ? "GND" : kind === "power" ? railName(p.label) : kind === "io" ? (p.mcuPin ?? p.label) : `X:${p.header}:${p.position}`;
      return { id: `${p.header}:${p.position}`, label: p.label, kind, node, ...(p.voltage !== undefined ? { volts: p.voltage } : {}), header: p.header };
    });
}

export interface BenchCtx {
  readonly grid: Grid;
  readonly boardPins: readonly BoardPin[];
  /** An item's footprint (its part's model, a resistor's, or a stand-in); null: unknown part. */
  footprint(item: BenchItem): Footprint | null;
}

class Joins {
  #up = new Map<string, string>();
  find(k: string): string {
    let r = k;
    while (this.#up.has(r) && this.#up.get(r) !== r) r = this.#up.get(r)!;
    let c = k;
    while (c !== r) {
      const n = this.#up.get(c) ?? r;
      this.#up.set(c, r);
      c = n;
    }
    if (!this.#up.has(r)) this.#up.set(r, r);
    return r;
  }
  join(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    // the smaller key wins: the same bench gives the same roots
    if (ra === rb) return;
    if (ra < rb) this.#up.set(rb, ra);
    else this.#up.set(ra, rb);
  }
}

export const legKey = (item: string, pin: string) => `p:${item}:${pin}`;
const boardKey = (node: string) => `b:${node}`;

export interface BenchGraph {
  readonly joins: Joins;
  /** Every node key, by its root. */
  readonly nets: ReadonlyMap<string, readonly string[]>;
  /** item → leg → the hole it lands in (null: plugged but off the grid; absent: loose). */
  readonly holes: ReadonlyMap<string, ReadonlyMap<string, string | null>>;
  readonly footprints: ReadonlyMap<string, Footprint>;
  readonly net: (key: string) => readonly string[];
}

/** A wire end's node key. */
export function endNode(e: BenchEnd, ctx: BenchCtx): string | null {
  if ("hole" in e) {
    const g = ctx.grid.group.get(e.hole);
    return g ? `h:${g}` : null;
  }
  if ("board" in e) {
    const p = ctx.boardPins.find((b) => b.id === e.board);
    return p ? boardKey(p.node) : null;
  }
  return legKey(e.item, e.pin);
}

export function benchGraph(bench: Bench, ctx: BenchCtx): BenchGraph {
  const joins = new Joins();
  const all = new Set<string>();
  const holes = new Map<string, Map<string, string | null>>();
  const footprints = new Map<string, Footprint>();
  for (const b of ctx.boardPins) all.add(boardKey(b.node));
  for (const item of bench.items) {
    const fp = ctx.footprint(item);
    if (!fp) continue;
    footprints.set(item.id, fp);
    const legs = new Map<string, string | null>();
    for (const s of legSpots(item, fp, ctx.grid)) {
      const k = legKey(item.id, s.name);
      all.add(k);
      joins.find(k);
      if ("hole" in item.at) {
        legs.set(s.name, s.hole);
        const g = s.hole ? ctx.grid.group.get(s.hole) : undefined;
        if (g) {
          all.add(`h:${g}`);
          joins.join(k, `h:${g}`);
        }
      }
    }
    if ("hole" in item.at) holes.set(item.id, legs);
    for (const pair of fp.joined ?? []) for (const other of pair.slice(1)) joins.join(legKey(item.id, pair[0]!), legKey(item.id, other));
  }
  for (const w of bench.wires) {
    const a = endNode(w.a, ctx);
    const b = endNode(w.b, ctx);
    if (!a || !b) continue;
    all.add(a);
    all.add(b);
    joins.join(a, b);
  }
  const nets = new Map<string, string[]>();
  for (const k of [...all].sort()) {
    const r = joins.find(k);
    const list = nets.get(r) ?? [];
    list.push(k);
    nets.set(r, list);
  }
  return { joins, nets, holes, footprints, net: (k) => nets.get(joins.find(k)) ?? [k] };
}

const boardNodesIn = (net: readonly string[]) => net.filter((k) => k.startsWith("b:")).map((k) => k.slice(2));

export interface BenchPins {
  /** part id → signal → board pin (as parts' pins write it). */
  readonly pins: ReadonlyMap<string, Record<string, string>>;
  /** LED part id → the resistor in series with its anode (ohms). */
  readonly resistors: ReadonlyMap<string, number>;
}

/** The pin string the project writes for a board node ("PB5", "GPIO17", or "8" on a board numbered so). */
function pinText(node: string, numeric: boolean): string {
  const m = /^GPIO(\d+)$/.exec(node);
  return numeric && m ? m[1]! : node;
}

/** Which board pin each part's signal reaches on the bench: directly, or through one resistor. */
export function benchPins(state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (module: string) => readonly string[]): BenchPins {
  const g = benchGraph(bench, ctx);
  const parts = state.parts ?? [];
  const numeric = parts.some((p) => Object.values(p.pins).some((v) => /^\d+$/.test(v)));
  const io = new Set(ctx.boardPins.filter((b) => b.kind === "io").map((b) => b.node));
  const resistors = bench.items.filter((i) => i.ohms !== undefined && g.footprints.has(i.id));
  const pins = new Map<string, Record<string, string>>();
  const series = new Map<string, number>();
  for (const part of parts) {
    const item = bench.items.find((i) => i.part === part.id);
    if (!item || !g.footprints.has(item.id)) continue;
    const out: Record<string, string> = {};
    for (const s of signalsOf(part.module)) {
      const net = g.net(legKey(item.id, s));
      let reach = boardNodesIn(net).filter((n) => io.has(n));
      let ohms: number | undefined;
      if (!reach.length)
        for (const r of resistors) {
          for (const [a, b] of [["1", "2"], ["2", "1"]] as const) {
            if (!net.includes(legKey(r.id, a))) continue;
            const far = boardNodesIn(g.net(legKey(r.id, b))).filter((n) => io.has(n));
            if (far.length && !reach.length) {
              reach = far;
              ohms = r.ohms;
            }
          }
        }
      if (reach.length) {
        const prev = part.pins[s];
        const pick = prev && reach.includes(mcuPinOf(prev)) ? mcuPinOf(prev) : [...reach].sort()[0]!;
        out[s] = pinText(pick, numeric);
        if (ohms !== undefined && (part.module === "led" || part.module === "led-rgb")) series.set(part.id, ohms);
      }
    }
    pins.set(part.id, out);
  }
  return { pins, resistors: series };
}

/** The project with its parts' pins as the bench connects them (the bench is what the student edited). */
export function applyBench(state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (module: string) => readonly string[]): ProjectState {
  const r = benchPins(state, bench, ctx, signalsOf);
  const parts = (state.parts ?? []).map((p): Part => {
    const pins = r.pins.get(p.id);
    if (!pins) return p;
    const ohms = r.resistors.get(p.id);
    const options = ohms !== undefined ? { ...p.options, resistor: ohms } : p.options;
    return { ...p, pins: { ...pins }, ...(options ? { options } : {}) };
  });
  return { ...state, parts, bench };
}

// ---- warnings --------------------------------------------------------------------------------------

export type BenchWarning =
  | { readonly kind: "noResistor"; readonly item: string }
  | { readonly kind: "short"; readonly wires: readonly string[] }
  | { readonly kind: "offHole"; readonly item: string; readonly pin: string }
  | { readonly kind: "buttonSameRow"; readonly item: string }
  | { readonly kind: "unconnected"; readonly item: string; readonly pin: string }
  | { readonly kind: "noBoardPin"; readonly item: string; readonly pin: string }
  | { readonly kind: "noSupply"; readonly item: string; readonly pin: string }
  | { readonly kind: "noGround"; readonly item: string; readonly pin: string }
  | { readonly kind: "boardPinFree"; readonly pin: string };

/** The bench's own checks, in the order a student meets them. `expected`: board pins a guided project uses. */
export function benchChecks(state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (module: string) => readonly string[], expected: readonly string[] = []): BenchWarning[] {
  const g = benchGraph(bench, ctx);
  const out: BenchWarning[] = [];
  const supply = new Set(ctx.boardPins.filter((b) => b.kind === "power" && b.node !== "AREF" && b.node !== "IOREF").map((b) => b.node));
  const isSupply = (net: readonly string[]) => boardNodesIn(net).some((n) => supply.has(n));
  const isGround = (net: readonly string[]) => boardNodesIn(net).includes("GND");
  const io = new Set(ctx.boardPins.filter((b) => b.kind === "io").map((b) => b.node));
  // a short: one net with a supply and ground (the wires on it are named)
  for (const [, net] of g.nets)
    if (isSupply(net) && isGround(net)) {
      const wires = bench.wires.filter((w) => {
        const a = endNode(w.a, ctx);
        return a !== null && net.includes(a);
      });
      out.push({ kind: "short", wires: wires.map((w) => w.id) });
    }
  const parts = new Map((state.parts ?? []).map((p) => [p.id, p]));
  for (const item of bench.items) {
    const fp = g.footprints.get(item.id);
    if (!fp) continue;
    const legs = g.holes.get(item.id);
    if (legs) for (const [pin, hole] of legs) if (hole === null) out.push({ kind: "offHole", item: item.id, pin });
    const part = item.part ? parts.get(item.part) : undefined;
    const lonely = (pin: string) => g.net(legKey(item.id, pin)).filter((k) => !k.startsWith("h:") && k !== legKey(item.id, pin) && !(fp.joined ?? []).some((pair) => pair.includes(pin) && pair.some((o) => k === legKey(item.id, o)))).length === 0;
    if (!part) {
      if (item.ohms !== undefined) for (const pin of ["1", "2"]) if (lonely(pin)) out.push({ kind: "unconnected", item: item.id, pin });
      continue;
    }
    if (part.module === "button" && g.joins.find(legKey(item.id, "OUT")) === g.joins.find(legKey(item.id, "2"))) out.push({ kind: "buttonSameRow", item: item.id });
    const noLeg = new Set(NO_LEG[part.module] ?? []);
    for (const s of signalsOf(part.module)) {
      if (!fp.pins.some((p) => p.name === s)) continue;
      const net = g.net(legKey(item.id, s));
      if (lonely(s)) out.push({ kind: "unconnected", item: item.id, pin: s });
      else if (!boardNodesIn(net).some((n) => io.has(n))) {
        const viaResistor = net.some((k) => bench.items.some((r) => r.ohms !== undefined && (k === legKey(r.id, "1") || k === legKey(r.id, "2"))));
        if (!viaResistor) out.push({ kind: "noBoardPin", item: item.id, pin: s });
      } else if ((part.module === "led" || part.module === "led-rgb") && s === "ANODE") out.push({ kind: "noResistor", item: item.id });
    }
    for (const s of supplyPins(part.module)) {
      if (noLeg.has(s) || !fp.pins.some((p) => p.name === s)) continue;
      const net = g.net(legKey(item.id, s));
      const wantsGround = s === "GND" || s === "K" || s === "2" || s === "3";
      if (lonely(s)) out.push({ kind: "unconnected", item: item.id, pin: s });
      else if (wantsGround && !isGround(net)) out.push({ kind: "noGround", item: item.id, pin: s });
      else if (!wantsGround && !isSupply(net)) out.push({ kind: "noSupply", item: item.id, pin: s });
    }
  }
  const reached = new Set([...g.nets.values()].filter((n) => n.some((k) => k.startsWith("p:"))).flatMap(boardNodesIn));
  for (const pin of expected) if (!reached.has(mcuPinOf(pin))) out.push({ kind: "boardPinFree", pin });
  return out;
}
