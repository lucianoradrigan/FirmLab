import type { BoardKit, KitPin } from "@firmlab/pack-schema/kit";
import type { Part, ProjectState } from "../integration";
import { mcuPinOf } from "../project-wiring";
import { type Footprint, type Grid, legSpots } from "./geometry";
import type { Bench, BenchEnd, BenchItem } from "./model";
import { CONVERTERS, isFiveVolt, MOTOR_PIN, NO_LEG, ON_REGULATOR, SOURCE_PINS, suits, supplyPins } from "./pins";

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

/** The board nodes a net reaches directly, and the ones it reaches across one resistor (with its ohms). */
function reachOf(g: BenchGraph, bench: Bench, key: string): { direct: string[]; across: { node: string; ohms: number }[] } {
  const net = g.net(key);
  const direct = boardNodesIn(net);
  const across: { node: string; ohms: number }[] = [];
  for (const r of bench.items) {
    if (r.ohms === undefined || !g.footprints.has(r.id)) continue;
    for (const [a, b] of [["1", "2"], ["2", "1"]] as const) {
      if (!net.includes(legKey(r.id, a))) continue;
      for (const node of boardNodesIn(g.net(legKey(r.id, b)))) across.push({ node, ohms: r.ohms });
    }
  }
  return { direct, across };
}

// Etapa 28.1.1: parts without polarity work either way round. Each pair of legs can swap: a LDR's
// two legs, a passive buzzer's, a button's two sides, a potentiometer's two ends.
const SWAPS: Readonly<Record<string, readonly [string, string]>> = {
  ldr: ["DIVIDER", "1"],
  "buzzer-passive": ["IN", "GND"],
  button: ["OUT", "2"],
  potentiometer: ["1", "3"],
};

type Want = "io" | "supply" | "ground" | "rail";

/** What each leg of a part wants to reach: a signal a board I/O pin, a supply pin its rail. */
function wantsOf(module: string, signals: readonly string[], anode = false): Map<string, Want> {
  const out = new Map<string, Want>();
  for (const s of signals) out.set(s, "io");
  for (const s of supplyPins(module)) {
    if (s === MOTOR_PIN[module]) continue; // its own supply: motorChecks
    if (s === CONVERTERS[module]?.output) continue; // it gives, it does not take
    if (module === "led-rgb") out.set(s, anode ? "supply" : "ground");
    else if (module === "ldr") out.set(s, "rail"); // a divider works from 5 V or from GND
    else out.set(s, s === "GND" || s === "K" || s === "2" || s === "3" ? "ground" : "supply");
  }
  return out;
}

interface Rails {
  readonly io: ReadonlySet<string>;
  readonly supply: ReadonlySet<string>;
}

function meets(want: Want, nodes: readonly string[], rails: Rails): boolean {
  if (want === "io") return nodes.some((n) => rails.io.has(n));
  if (want === "ground") return nodes.includes("GND");
  if (want === "supply") return nodes.some((n) => rails.supply.has(n));
  return nodes.includes("GND") || nodes.some((n) => rails.supply.has(n));
}

function railsOf(ctx: BenchCtx): Rails {
  return {
    io: new Set(ctx.boardPins.filter((b) => b.kind === "io").map((b) => b.node)),
    supply: new Set(ctx.boardPins.filter((b) => b.kind === "power" && b.node !== "AREF" && b.node !== "IOREF").map((b) => b.node)),
  };
}

/** leg name → the leg that plays it: a part without polarity placed the other way round swaps its pair. */
function orientation(g: BenchGraph, bench: Bench, item: BenchItem, module: string, signals: readonly string[], rails: Rails): (name: string) => string {
  const pair = SWAPS[module];
  if (!pair) return (n) => n;
  const wants = wantsOf(module, signals);
  const nodesOf = (leg: string) => {
    const r = reachOf(g, bench, legKey(item.id, leg));
    return [...r.direct, ...r.across.map((a) => a.node)];
  };
  const score = (map: (n: string) => string) => [...wants].filter(([name, want]) => meets(want, nodesOf(map(name)), rails)).length;
  const swap = (n: string) => (n === pair[0] ? pair[1] : n === pair[1] ? pair[0] : n);
  return score(swap) > score((n) => n) ? swap : (n) => n;
}

/** Which board pin each part's signal reaches on the bench: directly, or through one resistor. */
export function benchPins(state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (module: string) => readonly string[]): BenchPins {
  const g = benchGraph(bench, ctx);
  const parts = state.parts ?? [];
  const numeric = parts.some((p) => Object.values(p.pins).some((v) => /^\d+$/.test(v)));
  const rails = railsOf(ctx);
  const pins = new Map<string, Record<string, string>>();
  const series = new Map<string, number>();
  for (const part of parts) {
    const item = bench.items.find((i) => i.part === part.id);
    if (!item || !g.footprints.has(item.id)) continue;
    const signals = signalsOf(part.module);
    const leg = orientation(g, bench, item, part.module, signals, rails);
    const isLed = part.module === "led" || part.module === "led-rgb";
    const out: Record<string, string> = {};
    for (const s of signals) {
      const r = reachOf(g, bench, legKey(item.id, leg(s)));
      let reach = r.direct.filter((n) => rails.io.has(n));
      let ohms: number | undefined;
      if (!reach.length) {
        const far = r.across.filter((a) => rails.io.has(a.node));
        if (far.length) {
          reach = far.map((a) => a.node);
          ohms = far[0]!.ohms;
        }
      }
      if (!reach.length) continue;
      const prev = part.pins[s];
      const pick = prev && reach.includes(mcuPinOf(prev)) ? mcuPinOf(prev) : [...reach].sort()[0]!;
      out[s] = pinText(pick, numeric);
      // an LED's resistor may sit on its cathode's side as well: it is in series all the same
      if (isLed && ohms === undefined && part.module === "led") ohms = reachOf(g, bench, legKey(item.id, "K")).across.find((a) => a.node === "GND")?.ohms;
      if (isLed && ohms !== undefined) series.set(part.id, ohms);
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
  | { readonly kind: "ledReversed"; readonly item: string }
  | { readonly kind: "short"; readonly wires: readonly string[] }
  | { readonly kind: "offHole"; readonly item: string; readonly pin: string }
  | { readonly kind: "buttonSameRow"; readonly item: string }
  | { readonly kind: "unconnected"; readonly item: string; readonly pin: string }
  | { readonly kind: "noBoardPin"; readonly item: string; readonly pin: string }
  | { readonly kind: "noSupply"; readonly item: string; readonly pin: string }
  | { readonly kind: "noGround"; readonly item: string; readonly pin: string }
  | { readonly kind: "boardPinFree"; readonly pin: string }
  // Línea T, T2b.3: the battery holder and the motors it feeds
  | { readonly kind: "batteryToBoard"; readonly item: string; readonly pin: string }
  | { readonly kind: "batteryShort"; readonly item: string }
  | { readonly kind: "noCommonGround"; readonly item: string }
  | { readonly kind: "motorFromPin"; readonly item: string }
  | { readonly kind: "motorFromBoard"; readonly item: string; readonly pin: string }
  | { readonly kind: "noMotorSupply"; readonly item: string };

/** The bench's own checks, in the order a student meets them. `expected`: board pins a guided project uses. */
export function benchChecks(state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (module: string) => readonly string[], expected: readonly string[] = []): BenchWarning[] {
  const g = benchGraph(bench, ctx);
  const out: BenchWarning[] = [];
  const rails = railsOf(ctx);
  const isSupply = (net: readonly string[]) => boardNodesIn(net).some((n) => rails.supply.has(n));
  const isGround = (net: readonly string[]) => boardNodesIn(net).includes("GND");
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
  const holders = bench.items.flatMap((i) => {
    const module = (i.part ? parts.get(i.part)?.module : undefined) ?? "";
    const pins = SOURCE_PINS[module];
    return pins ? [{ item: i.id, module, plus: legKey(i.id, pins.plus), minus: legKey(i.id, pins.minus) }] : [];
  });
  // T2c.1: the 5 V regulator's output, a supply for the loads that go on it
  const outputs = bench.items.flatMap((i) => {
    const module = (i.part ? parts.get(i.part)?.module : undefined) ?? "";
    return isFiveVolt(module) ? [{ item: i.id, plus: legKey(i.id, CONVERTERS[module]!.output) }] : [];
  });
  const sources = [...parts.values()].filter((p) => SOURCE_PINS[p.module]);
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
    const signals = signalsOf(part.module);
    if (part.module === "button" && g.joins.find(legKey(item.id, "OUT")) === g.joins.find(legKey(item.id, "2"))) out.push({ kind: "buttonSameRow", item: item.id });
    if (part.module === "led") {
      out.push(...ledChecks(g, bench, item, rails, lonely));
      continue;
    }
    const holder = holders.find((h) => h.item === item.id);
    if (holder) {
      out.push(...holderChecks(g, holder, rails));
      continue;
    }
    const converter = CONVERTERS[part.module];
    if (converter) {
      const touched = boardNodesIn(g.net(legKey(item.id, converter.output))).find((n) => n !== "GND" && (rails.supply.has(n) || rails.io.has(n)));
      if (touched) out.push({ kind: "batteryToBoard", item: item.id, pin: touched });
    }
    const own = holders.filter((h) => suits(h.module, part.module));
    const feeds = ON_REGULATOR.has(part.module) ? [...own, ...outputs] : own;
    const motorPin = MOTOR_PIN[part.module];
    if (motorPin && fp.pins.some((p) => p.name === motorPin)) out.push(...motorChecks(g, item.id, motorPin, feeds, sources.some((s) => suits(s.module, part.module)), rails));
    if (part.module === "led-rgb" && signals.some((s) => reachOf(g, bench, legKey(item.id, s)).direct.some((n) => rails.io.has(n)))) out.push({ kind: "noResistor", item: item.id });
    const leg = orientation(g, bench, item, part.module, signals, rails);
    const noLeg = new Set(NO_LEG[part.module] ?? []);
    const wants = wantsOf(part.module, signals, part.options?.common === "anode");
    for (const [name, want] of wants) {
      if (noLeg.has(name) || !fp.pins.some((p) => p.name === name)) continue;
      const l = leg(name);
      if (lonely(l)) {
        out.push({ kind: "unconnected", item: item.id, pin: l });
        continue;
      }
      const r = reachOf(g, bench, legKey(item.id, l));
      // a signal may reach its pin through a resistor; a supply leg needs its rail directly
      const nodes = want === "io" || part.module === "led-rgb" ? [...r.direct, ...r.across.map((a) => a.node)] : r.direct;
      if (meets(want, nodes, rails)) continue;
      if (want === "supply" && ON_REGULATOR.has(part.module) && outputs.some((o) => g.net(o.plus).includes(legKey(item.id, l)))) continue;
      // its ground goes to the holder's −: what is missing is the holder's wire to the board
      if (want === "ground" && holders.some((h) => g.joins.find(h.minus) === g.joins.find(legKey(item.id, l)))) continue;
      out.push({ kind: want === "io" ? "noBoardPin" : want === "ground" ? "noGround" : "noSupply", item: item.id, pin: l });
    }
  }
  const reached = new Set([...g.nets.values()].filter((n) => n.some((k) => k.startsWith("p:"))).flatMap(boardNodesIn));
  for (const pin of expected) if (!reached.has(mcuPinOf(pin))) out.push({ kind: "boardPinFree", pin });
  return out;
}

/** T2b.3: a holder shares its − with the board's GND, and nothing else: its + only reaches motors. */
function holderChecks(g: BenchGraph, h: { readonly item: string; readonly plus: string; readonly minus: string }, rails: Rails): BenchWarning[] {
  const plus = g.net(h.plus);
  const touched = boardNodesIn(plus).find((n) => n !== "GND" && (rails.supply.has(n) || rails.io.has(n)));
  const out: BenchWarning[] = [];
  if (touched) out.push({ kind: "batteryToBoard", item: h.item, pin: touched });
  if (plus.includes(h.minus) || plus.includes("b:GND")) out.push({ kind: "batteryShort", item: h.item });
  else if (!boardNodesIn(g.net(h.minus)).includes("GND")) out.push({ kind: "noCommonGround", item: h.item });
  return out;
}

/** T2b.3: a motor's supply comes from the holder: never from a pin, nor from the board's 5 V. */
function motorChecks(g: BenchGraph, item: string, pin: string, holders: readonly { readonly plus: string }[], hasHolder: boolean, rails: Rails): BenchWarning[] {
  const net = g.net(legKey(item, pin));
  if (holders.some((h) => net.includes(h.plus))) return []; // and if the + also touches the board, the holder says it
  const nodes = boardNodesIn(net);
  if (nodes.some((n) => rails.io.has(n))) return [{ kind: "motorFromPin", item }];
  const rail = nodes.find((n) => rails.supply.has(n));
  if (rail) return [{ kind: "motorFromBoard", item, pin: rail }];
  // without a holder in the project its supply is outside the bench: nothing to say
  return hasHolder ? [{ kind: "noMotorSupply", item }] : [];
}

/**
 * An LED: its resistor may sit on either side (what matters is one in series between the pin and
 * GND); the anode toward GND or the cathode toward the pin is "reversed", the most common mistake.
 */
function ledChecks(g: BenchGraph, bench: Bench, item: BenchItem, rails: Rails, lonely: (pin: string) => boolean): BenchWarning[] {
  const loose = ["ANODE", "K"].filter(lonely);
  if (loose.length) return loose.map((pin) => ({ kind: "unconnected" as const, item: item.id, pin }));
  const a = reachOf(g, bench, legKey(item.id, "ANODE"));
  const k = reachOf(g, bench, legKey(item.id, "K"));
  const drives = (n: string) => rails.io.has(n) || rails.supply.has(n);
  const high = (r: typeof a) => ({ direct: r.direct.some(drives), across: r.across.some((x) => drives(x.node)) });
  const low = (r: typeof a) => ({ direct: r.direct.includes("GND"), across: r.across.some((x) => x.node === "GND") });
  const aHigh = high(a);
  const kLow = low(k);
  if ((aHigh.direct || aHigh.across) && (kLow.direct || kLow.across)) {
    // the right way round: a resistor on one side at least
    return aHigh.direct && kLow.direct ? [{ kind: "noResistor", item: item.id }] : [];
  }
  const aLow = low(a);
  const kHigh = high(k);
  if ((aLow.direct || aLow.across) && (kHigh.direct || kHigh.across)) return [{ kind: "ledReversed", item: item.id }];
  const out: BenchWarning[] = [];
  if (!aHigh.direct && !aHigh.across) out.push({ kind: "noBoardPin", item: item.id, pin: "ANODE" });
  if (!kLow.direct && !kLow.across) out.push({ kind: "noGround", item: item.id, pin: "K" });
  return out;
}
