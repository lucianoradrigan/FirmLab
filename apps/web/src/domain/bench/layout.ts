import type { Part, ProjectState } from "../integration";
import { mcuPinOf } from "../project-wiring";
import { type BenchCtx, type BoardPin, benchPins } from "./connect";
import { holeRowCol, itemOrigin, legSpots, TABLE_Z } from "./geometry";
import type { Bench, BenchEnd, BenchItem, BenchWire, BreadboardId, WireColor } from "./model";
import { CONVERTERS, firstSource, GROUND_LEGS, isFiveVolt, MOTOR_PIN, NEEDS_CELL, NO_LEG, ON_REGULATOR, SOURCE_PINS, suits, supplyPins } from "./pins";

// Etapa 28B.2: the bench laid out from the parts' pins, deterministically (the same project gives the
// same bench). The parts go along the breadboard in the project's order, each in its own block of
// columns with what it needs: an LED with its resistor, a light sensor with its divider's resistor, a
// button across the channel, a knob in the lower half. Power comes by the rails (red to the supply,
// black to ground) from the board. Parts with many pins or their own cable (servo, keypad, ultrasonic
// sensor, display) lie on the table in front, wired pin to pin. Used for projects and labs that have no
// bench yet, for «Tidy up», and for the University's reference 3D.

/** Parts that lie on the table even when their model could plug in. */
const ON_TABLE = new Set(["servo", "keypad-4x4", "hc-sr04", "lcd-16x2", "lcd-16x2-i2c", "dc-motor", "stepper-28byj48", "servo-continuous", "battery-3aa", "lipo-1s", "lipo-2s", "lipo-3s", "buck-5v", "ws2812b-strip", "relay", "st7789", "ssd1306", "rc522", "microsd-spi", "pca9685", ...NEEDS_CELL, ...Object.keys(CONVERTERS), ...Object.keys(SOURCE_PINS)]);
const WIDE: ReadonlySet<string> = new Set(["stepper-28byj48", "servo-continuous", "battery-3aa", "lipo-1s", "lipo-2s", "lipo-3s", "buck-5v"]);
const SIGNAL_COLORS: readonly WireColor[] = ["yellow", "green", "blue", "orange", "purple", "white"];
const FIRST_COLUMN = 4;
/** How far a part comes forward from its legs to count as a board, and the most that a breadboard's half holds, mm. */
const BOARD_FORWARD = 8;
const BOARD_DEEPEST = 26;

/** Línea T, T2b.3: the sources of energy go on the bench first: a motor's wire ends at one of them. */
export const sourcesFirst = (parts: readonly Part[]): Part[] => {
  const rank = (p: Part) => (SOURCE_PINS[p.module] ? 0 : CONVERTERS[p.module] ? 1 : 2);
  return [0, 1, 2].flatMap((r) => parts.filter((p) => rank(p) === r));
};

/** The legs that feed others: a wire on one of a part that left is loose. */
const FEEDING: ReadonlySet<string> = new Set([...Object.values(SOURCE_PINS).map((p) => p.plus), ...Object.values(CONVERTERS).map((c) => c.output)]);

interface Ctx {
  readonly ctx: BenchCtx;
  /** The project's battery holder, that feeds its motors. */
  readonly holder?: Part | undefined;
  /** T2c.1: its 5 V regulator, that feeds servos and strips. */
  readonly regulator?: Part | undefined;
  readonly signalsOf: (module: string) => readonly string[];
  readonly supplyMin: (module: string) => number | undefined;
}

class Builder {
  readonly items: BenchItem[];
  readonly wires: BenchWire[];
  readonly used = new Set<string>();
  col: number;
  tableX = -70;
  colorIndex = 0;
  readonly logic: string;
  readonly c: Ctx;
  constructor(c: Ctx, start: Bench) {
    this.c = c;
    this.items = [...start.items];
    this.wires = [...start.wires];
    for (const item of this.items) {
      const fp = c.ctx.footprint(item);
      if (fp && "hole" in item.at) for (const s of legSpots(item, fp, c.ctx.grid)) if (s.hole) this.used.add(s.hole);
      if (fp && "table" in item.at) this.tableX = Math.max(this.tableX, item.at.table[0] + fp.size[0] / 2 + 12);
    }
    for (const w of this.wires) for (const e of [w.a, w.b]) if ("hole" in e) this.used.add(e.hole);
    let maxCol = FIRST_COLUMN - 2;
    for (const h of this.used) {
      const rc = holeRowCol(h);
      if (rc) maxCol = Math.max(maxCol, rc.col);
    }
    this.col = maxCol + 2;
    const io = c.ctx.boardPins.find((b) => b.kind === "io" && b.volts !== undefined);
    this.logic = io?.volts === 5 && this.pin("5V") ? "5V" : this.pin("3V3") ? "3V3" : (c.ctx.boardPins.find((b) => b.kind === "power")?.node ?? "5V");
  }
  pin(node: string): BoardPin | undefined {
    return this.c.ctx.boardPins.find((b) => b.node === node && b.kind !== "other");
  }
  signalPin(part: Part, s: string): BoardPin | undefined {
    const v = part.pins[s];
    return v ? this.c.ctx.boardPins.find((b) => b.kind === "io" && b.node === mcuPinOf(v)) : undefined;
  }
  take(h: string): string {
    this.used.add(h);
    return h;
  }
  free(h: string): boolean {
    return this.c.ctx.grid.holes.has(h) && !this.used.has(h);
  }
  /** The free hole of a rail nearest to a column. */
  rail(id: string, near: number): BenchEnd {
    const rail = this.c.ctx.grid.rails.find((r) => r.id === id)!;
    const order = rail.columns.map((col, i) => ({ col, i })).sort((a, b) => Math.abs(a.col - near) - Math.abs(b.col - near) || a.col - b.col);
    const pick = order.find((o) => this.free(`${id}${o.i + 1}`)) ?? order[0]!;
    return { hole: this.take(`${id}${pick.i + 1}`) };
  }
  /** Power the rails of one side from the board (the bottom ones by jumpers from the top ones). */
  feed(side: "top" | "bottom"): void {
    const g = this.c.ctx.grid;
    const plus = g.rails.find((r) => r.side === side && r.sign === "+")!;
    const minus = g.rails.find((r) => r.side === side && r.sign === "-")!;
    if (this.wires.some((w) => w.id === `feed~${plus.id}`)) return;
    if (side === "top") {
      const v = this.pin(this.logic);
      const gnd = this.pin("GND");
      if (v) this.wires.push({ id: `feed~${plus.id}`, a: { board: v.id }, b: this.rail(plus.id, 0), color: "red" });
      if (gnd) this.wires.push({ id: `feed~${minus.id}`, a: { board: gnd.id }, b: this.rail(minus.id, 0), color: "black" });
    } else {
      this.feed("top");
      const topPlus = g.rails.find((r) => r.side === "top" && r.sign === "+")!;
      const topMinus = g.rails.find((r) => r.side === "top" && r.sign === "-")!;
      const far = g.columns;
      this.wires.push({ id: `feed~${plus.id}`, a: this.rail(topPlus.id, far), b: this.rail(plus.id, far), color: "red" });
      this.wires.push({ id: `feed~${minus.id}`, a: this.rail(topMinus.id, far), b: this.rail(minus.id, far), color: "black" });
    }
  }
  railOf(side: "top" | "bottom", sign: "+" | "-"): string {
    return this.c.ctx.grid.rails.find((r) => r.side === side && r.sign === sign)!.id;
  }
  wire(part: Part, a: BenchEnd, b: BenchEnd, color: WireColor): void {
    const n = this.wires.filter((w) => w.id.startsWith(`${part.id}~w`)).length;
    this.wires.push({ id: `${part.id}~w${n}`, a, b, color });
  }
  signalColor(): WireColor {
    return SIGNAL_COLORS[this.colorIndex++ % SIGNAL_COLORS.length]!;
  }
  /** A wire from a board signal pin to a hole (nothing when the signal is not connected). */
  toBoard(part: Part, s: string, hole: string): void {
    const p = this.signalPin(part, s);
    if (p) this.wire(part, { board: p.id }, { hole: this.take(hole) }, this.signalColor());
  }
  toRail(part: Part, hole: string, side: "top" | "bottom", sign: "+" | "-", col: number): void {
    this.feed(side);
    this.wire(part, { hole: this.take(hole) }, this.rail(this.railOf(side, sign), col), sign === "+" ? "red" : "black");
  }
  plug(id: string, hole: string, extra: Partial<BenchItem> = {}): void {
    this.items.push({ id, at: { hole }, rot: 0, ...extra });
  }
  fits(width: number): boolean {
    return this.col + width <= this.c.ctx.grid.columns;
  }
  /**
   * A resistor from a column of the top half straight into a rail, both legs in free holes (null: it
   * does not reach). Found by trying the placements near the column.
   */
  bridge(id: string, ohms: number, col: number, rail: string): BenchItem | null {
    const grid = this.c.ctx.grid;
    for (const row of ["a", "b", "c"])
      for (const rot of [1, 3])
        for (const hole of grid.holes.keys()) {
          const item: BenchItem = { id, ohms, at: { hole }, rot };
          const fp = this.c.ctx.footprint(item);
          if (!fp) return null;
          const legs = legSpots(item, fp, grid).map((l) => l.hole);
          if (legs.some((l) => !l || !this.free(l))) continue;
          if (legs.includes(`${row}${col}`) && legs.some((l) => l!.startsWith(rail) && /\d$/.test(l!) && grid.rails.some((r) => r.id === rail))) return item;
        }
    return null;
  }
  /** Mark a plugged item's legs as used. */
  mark(id: string): void {
    const item = this.items.find((i) => i.id === id)!;
    const fp = this.c.ctx.footprint(item);
    if (fp) for (const s of legSpots(item, fp, this.c.ctx.grid)) if (s.hole) this.used.add(s.hole);
  }
}

function placePart(b: Builder, part: Part): void {
  const fp = b.c.ctx.footprint({ id: part.id, part: part.id, at: { table: [0, 0] }, rot: 0 });
  if (!fp) return;
  const c = b.col;
  const h = (row: string, col: number) => `${row}${col}`;
  const m = part.module;
  const table = !fp.breadboard || ON_TABLE.has(m) || (fp.standIn && fp.pins.length > 6);
  if (!table) {
    if (m === "led") {
      // Etapa 28.1.2: the resistor bridges the cathode's column straight to the − rail, so the LED
      // needs one wire (from its pin); the older layout below stays when it does not fit
      const ohms = part.options?.resistor ?? 220;
      // the rail has a gap every five holes: shift the LED a column or two until its resistor reaches
      for (const shift of [0, 1, 2]) {
        const at = c + shift;
        if (!b.fits(shift + 3)) break;
        const led: BenchItem = { id: part.id, part: part.id, at: { hole: h("d", at) }, rot: 0 };
        const lfp = b.c.ctx.footprint(led);
        const k = lfp ? legSpots(led, lfp, b.c.ctx.grid).find((l) => l.name === "K")?.hole : undefined;
        const bridge = k ? b.bridge(`${part.id}~r`, ohms, holeRowCol(k)!.col, b.railOf("top", "-")) : null;
        if (!bridge) continue;
        b.items.push(led);
        b.items.push(bridge);
        b.mark(part.id);
        b.mark(bridge.id);
        b.feed("top");
        b.toBoard(part, "ANODE", h("a", at));
        b.col = at + 3;
        return;
      }
    }
    if (m === "led-rgb") {
      // Línea T, T2b.5: the LED across four columns; each colour's resistor from its column, in a row
      // of its own, to a free one, and the board's wire there. Legs from the left: R, common, G, B.
      if (!b.fits(12)) return placeOnTable(b, part);
      const ohms = part.options?.resistor ?? 220;
      const anode = part.options?.common === "anode";
      b.plug(part.id, h("d", c + 4), { part: part.id });
      b.mark(part.id);
      for (const [s, row, from, end] of [
        ["R", "b", c, c],
        ["G", "b", c + 6, c + 10],
        ["B", "c", c + 7, c + 11],
      ] as const) {
        b.plug(`${part.id}~r${s}`, h(row, from), { ohms });
        b.mark(`${part.id}~r${s}`);
        b.toBoard(part, s, h("a", end));
      }
      b.toRail(part, h("e", c + 5), "top", anode ? "+" : "-", c + 5);
      b.col = c + 13;
      return;
    }
    if (m === "led") {
      if (!b.fits(7)) return placeOnTable(b, part);
      const ohms = part.options?.resistor ?? 220;
      b.plug(`${part.id}~r`, h("b", c), { ohms });
      b.plug(part.id, h("d", c + 4), { part: part.id });
      b.mark(`${part.id}~r`);
      b.mark(part.id);
      b.toBoard(part, "ANODE", h("a", c));
      b.toRail(part, h("e", c + 5), "top", "-", c + 5);
      b.col = c + 8;
      return;
    }
    if (m === "ds18b20") {
      // Línea P, P3: its 4.7 kΩ straight from the data leg's column to the + rail, where it reaches.
      for (const shift of [0, 1, 2]) {
        const at = c + shift;
        if (!b.fits(shift + 4)) break;
        const item: BenchItem = { id: part.id, part: part.id, at: { hole: h("d", at) }, rot: 0 };
        const col = (leg: string) => holeRowCol(legSpots(item, fp, b.c.ctx.grid).find((l) => l.name === leg)?.hole ?? "")?.col;
        const [dq, vcc, gnd] = [col("DQ"), col("VCC"), col("GND")];
        if (dq === undefined || vcc === undefined || gnd === undefined) break;
        const bridge = b.bridge(`${part.id}~r`, 4700, dq, b.railOf("top", "+"));
        if (!bridge) continue;
        b.items.push(item, bridge);
        b.mark(part.id);
        b.mark(bridge.id);
        b.toRail(part, h("e", vcc), "top", "+", vcc);
        b.toRail(part, h("e", gnd), "top", "-", gnd);
        b.toBoard(part, "DQ", h("e", dq));
        b.col = at + 5;
        return;
      }
    }
    if (m === "ldr") {
      if (!b.fits(7)) return placeOnTable(b, part);
      b.plug(part.id, h("d", c), { part: part.id });
      b.plug(`${part.id}~r`, h("b", c + 1), { ohms: 10_000 });
      b.mark(part.id);
      b.mark(`${part.id}~r`);
      b.toBoard(part, "DIVIDER", h("a", c + 1));
      b.toRail(part, h("e", c), "top", "+", c);
      b.toRail(part, h("e", c + 5), "top", "-", c + 5);
      b.col = c + 8;
      return;
    }
    if (m === "button") {
      const external = part.options?.pullup === "external";
      if (!b.fits(external ? 6 : 4)) return placeOnTable(b, part);
      b.plug(part.id, h("e", c), { part: part.id });
      b.mark(part.id);
      b.toBoard(part, "OUT", h("a", c));
      b.toRail(part, h("j", c + 2), "bottom", "-", c + 2);
      if (external) {
        b.plug(`${part.id}~r`, h("b", c), { ohms: 10_000 });
        b.mark(`${part.id}~r`);
        b.toRail(part, h("a", c + 4), "top", "+", c + 4);
      }
      b.col = c + (external ? 7 : 5);
      return;
    }
    if (m === "potentiometer") {
      if (!b.fits(6)) return placeOnTable(b, part);
      b.plug(part.id, h("g", c), { part: part.id });
      b.mark(part.id);
      b.toRail(part, h("j", c), "bottom", "+", c);
      b.toBoard(part, "WIPER", h("j", c + 2));
      b.toRail(part, h("j", c + 4), "bottom", "-", c + 4);
      b.col = c + 7;
      return;
    }
    // Any other part that plugs in: its legs in row c, one wire per leg from row a (signals) or e (power).
    const xs = fp.pins.map((p) => p.at[0]);
    const span = Math.round((Math.max(...xs) - Math.min(...xs)) / 2.54) + 1;
    if (!b.fits(span + 1)) return placeOnTable(b, part);
    const first = fp.pins[0]!;
    // Línea P, P2: a board that comes forward from its header goes in row e, over the channel: the four
    // rows behind stay free for its wires. Its width, not only its pins, keeps the columns.
    const forward = fp.size[2] / 2 - Math.max(...fp.pins.map((p) => p.at[2]));
    const board = forward > BOARD_FORWARD;
    const before = board ? Math.max(0, Math.ceil((fp.size[0] / 2 + Math.min(...xs)) / 2.54)) : 0;
    const after = board ? Math.max(0, Math.ceil((fp.size[0] / 2 - Math.max(...xs)) / 2.54)) : 0;
    if (board && (forward > BOARD_DEEPEST || !b.fits(before + span + after))) return placeOnTable(b, part);
    const supplyRow = board ? "b" : "e";
    const firstCol = c + before + Math.round((first.at[0] - Math.min(...xs)) / 2.54);
    b.plug(part.id, h(board ? "e" : "c", firstCol), { part: part.id });
    b.mark(part.id);
    const item = b.items.at(-1)!;
    const noLeg = new Set(NO_LEG[m] ?? []);
    const supplies = new Set(supplyPins(m).filter((s) => !noLeg.has(s)));
    for (const s of legSpots(item, fp, b.c.ctx.grid)) {
      const rc = s.hole ? holeRowCol(s.hole) : null;
      if (!rc) continue;
      if (supplies.has(s.name)) {
        const ground = GROUND_LEGS.has(s.name);
        if (!ground && (b.c.supplyMin(m) ?? 0) > 3.6 && b.logic !== "5V" && b.pin("5V")) {
          b.wire(part, { hole: b.take(h(supplyRow, rc.col)) }, { board: b.pin("5V")!.id }, "red");
        } else b.toRail(part, h(supplyRow, rc.col), "top", ground ? "-" : "+", rc.col);
      } else b.toBoard(part, s.name, h("a", rc.col));
    }
    b.col = c + before + span + after + 2;
    return;
  }
  placeOnTable(b, part);
}

/** A part loose on the table in front of the breadboard, wired pin to pin. */
function placeOnTable(b: Builder, part: Part): void {
  const probe = { id: part.id, part: part.id, at: { table: [0, 0] as [number, number] }, rot: 0 };
  const fp = b.c.ctx.footprint(probe);
  if (!fp) return;
  const pinsZ = fp.pins.map((p) => p.at[2]);
  // The pins face the breadboard: the item's back edge (its pins) sits just in front of it.
  const back = Math.min(...pinsZ, -fp.size[2] / 2);
  // A model whose legs are past its middle (a motor plugged into its driver board) takes that much more.
  const left = WIDE.has(part.module) ? Math.max(fp.size[0] / 2, 6 - Math.min(...fp.pins.map((p) => p.at[0]))) : fp.size[0] / 2;
  const x = b.tableX + left;
  const z = TABLE_Z + 4 - back;
  const item: BenchItem = { id: part.id, part: part.id, at: { table: [Math.round(x * 10) / 10, Math.round(z * 10) / 10] }, rot: 0 };
  b.items.push(item);
  b.tableX = x + fp.size[0] / 2 + 14;
  const noLeg = new Set(NO_LEG[part.module] ?? []);
  const supplies = new Set(supplyPins(part.module).filter((s) => !noLeg.has(s)));
  const { origin } = itemOrigin(item, fp, b.c.ctx.grid);
  for (const p of fp.pins) {
    const col = Math.max(1, Math.min(b.c.ctx.grid.columns, Math.round((origin[0] + p.at[0]) / 2.54 + (b.c.ctx.grid.columns + 1) / 2)));
    const end: BenchEnd = { item: part.id, pin: p.name };
    // T2b.3: a motor's supply is the battery holder's +, straight, never the board's; without a
    // holder it is an external one that the bench does not have.
    // T2c.1: with a regulator, the 5 V loads take theirs from it.
    const regulator = ON_REGULATOR.has(part.module) && p.name === "VCC" ? b.items.find((i) => i.part && b.c.regulator?.id === i.part) : undefined;
    if (regulator) {
      b.wire(part, end, { item: regulator.id, pin: CONVERTERS[b.c.regulator!.module]!.output }, "red");
      continue;
    }
    if (p.name === CONVERTERS[part.module]?.output) continue;
    if (p.name === MOTOR_PIN[part.module]) {
      const holder = b.c.holder;
      if (holder && suits(holder.module, part.module) && b.items.some((i) => i.part === holder.id)) b.wire(part, end, { item: b.items.find((i) => i.part === holder.id)!.id, pin: SOURCE_PINS[holder.module]!.plus }, "red");
      continue;
    }
    if (p.name === SOURCE_PINS[part.module]?.plus) continue;
    if (supplies.has(p.name)) {
      const ground = GROUND_LEGS.has(p.name) || p.name === SOURCE_PINS[part.module]?.minus;
      if (!ground && (b.c.supplyMin(part.module) ?? 0) > 3.6 && b.logic !== "5V" && b.pin("5V")) b.wire(part, end, { board: b.pin("5V")!.id }, "red");
      else {
        b.feed("bottom");
        b.wire(part, end, b.rail(b.railOf("bottom", ground ? "-" : "+"), col), ground ? "black" : "red");
      }
    } else if (b.c.signalsOf(part.module).includes(p.name)) {
      const bp = b.signalPin(part, p.name);
      if (bp) b.wire(part, end, { board: bp.id }, b.signalColor());
    }
  }
}

/** The parts placed on a bench (new parts after what is there), deterministically. */
export function placeParts(start: Bench, parts: readonly Part[], c: Ctx): Bench {
  const b = new Builder(c, start);
  for (const part of sourcesFirst(parts)) placePart(b, part);
  return { breadboard: start.breadboard, items: b.items, wires: b.wires };
}

export function autoBench(state: ProjectState, ctx: BenchCtx, signalsOf: (m: string) => readonly string[], supplyMin: (m: string) => number | undefined = () => undefined, breadboard: BreadboardId = "protoboard-830"): Bench {
  return placeParts({ breadboard, items: [], wires: [] }, state.parts ?? [], { ctx, signalsOf, supplyMin, holder: holderOf(state), regulator: regulatorOf(state) });
}

/** The battery holder of a project, if it has one. */
export const regulatorOf = (state: ProjectState): Part | undefined => (state.parts ?? []).find((p) => isFiveVolt(p.module));
export const holderOf = (state: ProjectState): Part | undefined => firstSource(state.parts ?? []);

const same = (a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>, signals: readonly string[]) =>
  signals.every((s) => (a[s] ? mcuPinOf(a[s]) : "") === (b[s] ? mcuPinOf(b[s]) : ""));

/**
 * The bench after the student connected by buses (Etapa 26): parts whose pins no longer match what
 * the bench connects, and new parts, are taken off with what was placed for them and placed again
 * automatically; parts that were deleted go away with their resistors and wires. Unchanged: the same
 * bench object.
 */
export function syncBench(state: ProjectState, bench: Bench, ctx: BenchCtx, signalsOf: (m: string) => readonly string[], supplyMin: (m: string) => number | undefined = () => undefined): Bench {
  const parts = state.parts ?? [];
  const ids = new Set(parts.map((p) => p.id));
  const now = benchPins(state, bench, ctx, signalsOf);
  const moved = parts.filter((p) => !bench.items.some((i) => i.part === p.id) || !same(p.pins, now.pins.get(p.id) ?? {}, signalsOf(p.module)));
  // T2b.3: a battery holder that comes or goes takes the motors' supply wire with it.
  const holderChanged = moved.some((p) => SOURCE_PINS[p.module] || CONVERTERS[p.module]) || (!holderOf(state) && bench.wires.some((w) => [w.a, w.b].some((e) => "item" in e && !ids.has(e.item) && FEEDING.has(e.pin))));
  const dirty = holderChanged ? parts.filter((p) => moved.includes(p) || MOTOR_PIN[p.module] || ON_REGULATOR.has(p.module)) : moved;
  const gone = bench.items.filter((i) => i.part !== undefined && !ids.has(i.part)).map((i) => i.part!);
  if (!dirty.length && !gone.length) return bench;
  const drop = new Set([...dirty.map((p) => p.id), ...gone]);
  const owner = (id: string) => id.split("~")[0]!;
  const kept: Bench = {
    breadboard: bench.breadboard,
    items: bench.items.filter((i) => !drop.has(i.part ?? owner(i.id))),
    wires: bench.wires.filter((w) => !drop.has(owner(w.id)) && ![w.a, w.b].some((e) => "item" in e && drop.has(e.item))),
  };
  return placeParts(kept, dirty, { ctx, signalsOf, supplyMin, holder: holderOf(state), regulator: regulatorOf(state) });
}
