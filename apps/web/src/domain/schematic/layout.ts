import type { Board } from "../board";
import type { Component, Netlist, NetBus, NetPin } from "./netlist";
import { type BoxPin, box, button, capacitor, DIR, switchDown, type Gfx, header, isTwoPort, led, mosfet, PITCH, PIN_LEN, pot, powerFlag, powerSymbol, resistor, type SymbolDef, snap, TEXT, textWidth, twoPort } from "./symbols";

// Etapa 20.5, rehecho en la Etapa 26.3: the schematic as an engineer draws it in KiCad. One block
// per device with its title (reference, value, I²C address or chip select), its supply and ground
// as power symbols (no long wires), short orthogonal wires on the 1.27 mm grid, and net labels
// (SDA, SCL, MOSI, CS_ST7789…) where a block meets the rest. The board in the middle, its pins
// grouped: supply on top, ground at the bottom, buses on the right, plain GPIO on the left; the
// bus devices in a column to its right, the rest to its left; a sheet (A4 landscape, or the next
// size up) with a title block. Our own algorithm, deterministic: the same netlist gives the same
// drawing. The page (SVG, PDF) and the KiCad file are drawn from the same Drawing.

// ── The drawing ──────────────────────────────────────────────────────────────────────────────

export interface Placed {
  readonly def: SymbolDef;
  readonly x: number;
  readonly y: number;
  readonly ref: string;
  readonly value: string;
  readonly block: string;
  readonly part?: string;
  readonly board?: string;
  /** Línea P, P1: its footprint and the official symbol it stands for, for KiCad. */
  readonly footprint?: string;
  readonly librarySymbol?: string;
  /** Pins the board has but the project does not use: no-connect in KiCad. */
  readonly refText?: { readonly x: number; readonly y: number; readonly anchor: "start" | "middle" | "end" };
  readonly valueText?: { readonly x: number; readonly y: number; readonly anchor: "start" | "middle" | "end" };
}
export interface Wire {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly net: string;
  readonly block: string;
}
export interface NetLabelAt {
  readonly net: string;
  readonly x: number;
  readonly y: number;
  readonly side: "left" | "right";
  readonly block: string;
}
export interface Note {
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly size: number;
  readonly anchor: "start" | "middle" | "end";
  readonly bold?: boolean;
  readonly block: string;
}
export interface Paper {
  readonly name: "A4" | "A3" | "A2" | "A1" | "fit";
  readonly portrait: boolean;
  readonly w: number;
  readonly h: number;
}
export interface TitleInfo {
  readonly title: string;
  readonly date: string;
  readonly rev: string;
  readonly company?: string;
}
export interface Drawing {
  readonly paper: Paper;
  readonly title?: TitleInfo;
  readonly symbols: readonly Placed[];
  readonly wires: readonly Wire[];
  readonly junctions: readonly { readonly x: number; readonly y: number; readonly net: string; readonly block: string }[];
  readonly labels: readonly NetLabelAt[];
  readonly noConnects: readonly { readonly x: number; readonly y: number; readonly block: string }[];
  readonly notes: readonly Note[];
  readonly blocks: readonly BlockBox[];
  /** KiCad only: a power flag on each supply, so its checks know the nets are fed. */
  readonly flags: readonly Placed[];
  /** KiCad only: the names of the flags that are on a net without a supply symbol. */
  readonly flagLabels?: readonly NetLabelAt[];
}
export interface BlockBox {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly part?: string;
  readonly board?: string;
}

// ── What the page draws (SVG, PDF): plain shapes ─────────────────────────────────────────────

export type ItemKind = "line" | "rect" | "poly" | "circle" | "text";
export interface Item {
  readonly kind: ItemKind;
  /** line: x1,y1,x2,y2; rect: x,y,w,h; poly: points; circle: cx,cy,r; text: x,y */
  readonly n: readonly number[];
  readonly text?: string;
  readonly anchor?: "start" | "middle" | "end";
  readonly size?: number;
  /** frame (sheet border, title block), body (a symbol), pin, wire, label, title, value, glyph. */
  readonly role: "frame" | "body" | "pin" | "wire" | "label" | "title" | "value" | "glyph";
  readonly fill?: boolean;
  readonly bold?: boolean;
  readonly net?: string;
  readonly bus?: NetBus;
  /** The component (ref), project part and block it belongs to, for the selection and the moves. */
  readonly ref?: string;
  readonly part?: string;
  readonly block?: string;
}
export interface LabelSpot {
  readonly net: string;
  readonly bus: NetBus;
  readonly x: number;
  readonly y: number;
  readonly side: "left" | "right";
}
export interface Sheet {
  readonly width: number;
  readonly height: number;
  readonly items: readonly Item[];
  /** Where each net label sits: the view adds the simulation's state next to it. */
  readonly labels: readonly LabelSpot[];
  /** Each component's box, for the selection and the zoom-to. */
  readonly boxes: ReadonlyMap<string, { x: number; y: number; w: number; h: number; part?: string; board?: string }>;
  readonly drawing: Drawing;
}

/** A net label's width: its text and the arrow. */
export const labelWidth = (text: string): number => Math.round(textWidth(text) + 14);

// ── Units: 1 u = 0.127 mm ────────────────────────────────────────────────────────────────────

export const U_MM = 0.127;
const MARGIN = 80; // the frame, about 10 mm in
const ORIGIN = 120; // where the drawing starts inside the frame
export const TITLE_W = 1100;
export const TITLE_H = 260;
const PAPERS: readonly { name: Paper["name"]; w: number; h: number }[] = [
  { name: "A4", w: 297, h: 210 },
  { name: "A3", w: 420, h: 297 },
  { name: "A2", w: 594, h: 420 },
  { name: "A1", w: 841, h: 594 },
].map((p) => ({ name: p.name as Paper["name"], w: p.w / U_MM, h: p.h / U_MM }));

// ── A block, built in its own coordinates ────────────────────────────────────────────────────

interface Ctx {
  readonly bus: (net: string) => NetBus;
  readonly nodes: (net: string) => number;
  readonly power: (net: string) => boolean;
  readonly ground: (net: string) => boolean;
  /** A circuit: a net can be on several pins, and what hangs from it is drawn on one. */
  readonly once?: boolean;
}

class Block {
  symbols: Placed[] = [];
  wires: Wire[] = [];
  junctions: { x: number; y: number; net: string; block: string }[] = [];
  labels: NetLabelAt[] = [];
  ncs: { x: number; y: number; block: string }[] = [];
  notes: Note[] = [];
  /** Labels waiting to be lined up: from a point, along +x, at least `s` out. */
  pending: { x: number; y: number; s: number; net: string }[] = [];
  readonly id: string;
  readonly ctx: Ctx;
  readonly meta: { part?: string; board?: string };
  constructor(id: string, ctx: Ctx, meta: { part?: string; board?: string }) {
    this.id = id;
    this.ctx = ctx;
    this.meta = meta;
  }

  sym(def: SymbolDef, x: number, y: number, ref: string, value: string, texts: { ref?: Placed["refText"]; value?: Placed["valueText"] } = {}) {
    this.symbols.push({ def, x, y, ref, value, block: this.id, ...this.meta, ...(texts.ref ? { refText: texts.ref } : {}), ...(texts.value ? { valueText: texts.value } : {}) });
  }
  wire(x1: number, y1: number, x2: number, y2: number, net: string) {
    if (x1 !== x2 || y1 !== y2) this.wires.push({ x1, y1, x2, y2, net, block: this.id });
  }
  /** A supply or ground symbol on a point: its own symbol, named by its net. */
  power(net: string, x: number, y: number) {
    const ground = this.ctx.ground(net);
    this.symbols.push({ def: powerSymbol(net, ground), x, y, ref: "#PWR", value: net, block: this.id, ...this.meta, ...(ground ? {} : { valueText: { x, y: y - 14, anchor: "middle" as const } }) });
  }
  /** A pin's end: a supply or ground symbol, a no-connect, or a label to line up later. */
  end(net: string, x: number, y: number, s = 0) {
    if (this.ctx.power(net) || this.ctx.ground(net)) this.power(net, x, y);
    else if (this.ctx.nodes(net) < 2) this.ncs.push({ x, y, block: this.id });
    else this.pending.push({ x, y, s, net });
  }
  /** Line up the pending labels at the same x (the farthest one's), wires out to it. */
  align() {
    if (!this.pending.length) return;
    const x = Math.max(...this.pending.map((p) => p.x + p.s));
    for (const p of this.pending) {
      this.wire(p.x + p.s, p.y, x, p.y, p.net);
      this.labels.push({ net: p.net, x, y: p.y, side: "right", block: this.id });
    }
    this.pending = [];
  }
  note(x: number, y: number, text: string, size: number, anchor: Note["anchor"], bold = false) {
    this.notes.push({ x, y, text, size, anchor, bold, block: this.id });
  }

  /** Everything's extent, texts and labels included. */
  bbox(): { x: number; y: number; w: number; h: number } {
    const xs: number[] = [];
    const ys: number[] = [];
    const add = (x: number, y: number) => {
      xs.push(x);
      ys.push(y);
    };
    for (const s of this.symbols) {
      for (const [x, y] of symbolExtent(s)) add(x, y);
    }
    for (const w of this.wires) {
      add(w.x1, w.y1);
      add(w.x2, w.y2);
    }
    for (const l of this.labels) {
      const w = labelWidth(l.net) + 8;
      add(l.side === "right" ? l.x + w : l.x - w, l.y - 9);
      add(l.x, l.y + 9);
    }
    for (const n of this.ncs) {
      add(n.x - 6, n.y - 6);
      add(n.x + 6, n.y + 6);
    }
    for (const n of this.notes) {
      const w = textWidth(n.text, n.size) * (n.bold ? 1.08 : 1);
      const x0 = n.anchor === "start" ? n.x : n.anchor === "end" ? n.x - w : n.x - w / 2;
      add(x0, n.y - n.size * 0.8);
      add(x0 + w, n.y + n.size * 0.25);
    }
    if (!xs.length) return { x: 0, y: 0, w: 0, h: 0 };
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }

  /** The block seen in a mirror: built facing right, it faces left. */
  mirror() {
    const mx = (x: number) => -x;
    const flip = (a: "start" | "middle" | "end") => (a === "start" ? "end" : a === "end" ? "start" : "middle");
    this.symbols = this.symbols.map((s) => ({
      ...s,
      def: s.def.power ? s.def : mirrorDef(s.def),
      x: mx(s.x),
      ...(s.refText ? { refText: { x: mx(s.refText.x), y: s.refText.y, anchor: flip(s.refText.anchor) } } : {}),
      ...(s.valueText ? { valueText: { x: mx(s.valueText.x), y: s.valueText.y, anchor: flip(s.valueText.anchor) } } : {}),
    }));
    // Side by side, the reference still goes first.
    this.symbols = this.symbols.map((s) => (s.refText && s.valueText && s.refText.y === s.valueText.y && s.refText.x > s.valueText.x ? { ...s, refText: s.valueText, valueText: s.refText } : s));
    this.wires = this.wires.map((w) => ({ ...w, x1: mx(w.x1), x2: mx(w.x2) }));
    this.junctions = this.junctions.map((j) => ({ ...j, x: mx(j.x) }));
    this.labels = this.labels.map((l) => ({ ...l, x: mx(l.x), side: l.side === "right" ? "left" : "right" }));
    this.ncs = this.ncs.map((n) => ({ ...n, x: mx(n.x) }));
    this.notes = this.notes.map((n) => ({ ...n, x: mx(n.x), anchor: flip(n.anchor) }));
  }

  /** A title over the block: reference and value, then the bus (address, chip select). */
  title(line1: string, line2?: string) {
    const b = this.bbox();
    const y = b.y - 10 - (line2 ? 14 : 0);
    this.note(b.x, y, line1, 11, "start", true);
    if (line2) this.note(b.x, y + 14, line2, 9, "start");
  }

  move(dx: number, dy: number) {
    this.symbols = this.symbols.map((s) => ({
      ...s,
      x: s.x + dx,
      y: s.y + dy,
      ...(s.refText ? { refText: { ...s.refText, x: s.refText.x + dx, y: s.refText.y + dy } } : {}),
      ...(s.valueText ? { valueText: { ...s.valueText, x: s.valueText.x + dx, y: s.valueText.y + dy } } : {}),
    }));
    this.wires = this.wires.map((w) => ({ ...w, x1: w.x1 + dx, y1: w.y1 + dy, x2: w.x2 + dx, y2: w.y2 + dy }));
    this.junctions = this.junctions.map((j) => ({ ...j, x: j.x + dx, y: j.y + dy }));
    this.labels = this.labels.map((l) => ({ ...l, x: l.x + dx, y: l.y + dy }));
    this.ncs = this.ncs.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
    this.notes = this.notes.map((n) => ({ ...n, x: n.x + dx, y: n.y + dy }));
  }
  /** Put its top-left corner at (x, y), on the grid. */
  place(x: number, y: number) {
    const b = this.bbox();
    this.move(snap(x - b.x), snap(y - b.y));
  }
}

/** A symbol's drawing, mirrored left to right. */
export function mirrorDef(def: SymbolDef): SymbolDef {
  const flipDir = { L: "R", R: "L", U: "U", D: "D" } as const;
  const gfx = def.gfx.map((g): Gfx => {
    switch (g.t) {
      case "rect":
        return { ...g, x: -g.x - g.w };
      case "line":
      case "poly":
        return { ...g, pts: g.pts.map((v, i) => (i % 2 === 0 ? -v : v)) };
      case "circle":
        return { ...g, cx: -g.cx };
      case "text":
        return { ...g, x: -g.x, anchor: g.anchor === "start" ? "end" : g.anchor === "end" ? "start" : "middle" };
    }
  });
  return { ...def, gfx, pins: def.pins.map((p) => ({ ...p, x: -p.x, dir: flipDir[p.dir] })), refAt: [-def.refAt[0], def.refAt[1]], valueAt: [-def.valueAt[0], def.valueAt[1]] };
}

/** The points a placed symbol covers: its drawing, its pins, its texts. */
export function symbolExtent(s: Placed): [number, number][] {
  const out: [number, number][] = [];
  for (const g of s.def.gfx) {
    if (g.t === "rect") out.push([s.x + g.x, s.y + g.y], [s.x + g.x + g.w, s.y + g.y + g.h]);
    else if (g.t === "circle") out.push([s.x + g.cx - g.r, s.y + g.cy - g.r], [s.x + g.cx + g.r, s.y + g.cy + g.r]);
    else if (g.t === "text") {
      const w = textWidth(g.text, g.size);
      const x0 = g.anchor === "start" ? g.x : g.anchor === "end" ? g.x - w : g.x - w / 2;
      out.push([s.x + x0, s.y + g.y - g.size * 0.8], [s.x + x0 + w, s.y + g.y + g.size * 0.25]);
    } else for (let i = 0; i + 1 < g.pts.length; i += 2) out.push([s.x + (g.pts[i] ?? 0), s.y + (g.pts[i + 1] ?? 0)]);
  }
  for (const p of s.def.pins) {
    const [dx, dy] = DIR[p.dir];
    out.push([s.x + p.x, s.y + p.y], [s.x + p.x + dx * p.len, s.y + p.y + dy * p.len]);
  }
  for (const [t, text] of [
    [s.refText, s.ref],
    [s.valueText, s.value],
  ] as const) {
    if (!t) continue;
    const w = textWidth(text, 9);
    const x0 = t.anchor === "start" ? t.x : t.anchor === "end" ? t.x - w : t.x - w / 2;
    out.push([x0, t.y - 8], [x0 + w, t.y + 2]);
  }
  return out;
}

// ── The devices' blocks ──────────────────────────────────────────────────────────────────────

const isTwo = (c: Component) => c.pins.length === 2 && (c.symbol === "resistor" || c.symbol === "ldr" || c.symbol === "capacitor" || c.symbol === "led" || c.symbol === "button" || isTwoPort(c.symbol));
/** The drawing of a two-terminal part, `a` at its origin. */
const twoDef = (c: Component, vertical: boolean, a: string, b: string): SymbolDef => {
  if (isTwoPort(c.symbol) || c.symbol === "led") return twoPort(c.ref, c.symbol, vertical, a, b);
  if (c.symbol === "button" && !vertical) return button(c.ref, a, b);
  return (c.symbol === "capacitor" ? capacitor : c.symbol === "button" ? switchDown : resistor)(c.ref, vertical, a, b);
};

/** A passive that goes from a net to a supply or ground (a pull-up, a divider's lower half). */
interface Shunt {
  readonly c: Component;
  readonly net: string;
  readonly rail: string;
  readonly up: boolean;
}

function classify(part: Component, extras: readonly Component[], ctx: Ctx) {
  const own = new Set(part.pins.map((p) => p.net));
  const shunts: Shunt[] = [];
  const series: { c: Component; inner: string; outer: string }[] = [];
  const others: Component[] = [];
  /** Línea P, P1: between a supply and ground: a chip's decoupling. */
  const rails: { c: Component; plus: string; minus: string }[] = [];
  for (const c of extras) {
    const [a, b] = c.pins;
    if (!isTwo(c) || !a || !b) {
      others.push(c);
      continue;
    }
    const railA = ctx.power(a.net) || ctx.ground(a.net);
    const railB = ctx.power(b.net) || ctx.ground(b.net);
    if (railA && railB) {
      const [plus, minus] = ctx.ground(a.net) ? [b.net, a.net] : [a.net, b.net];
      rails.push({ c, plus, minus });
    } else if (railA !== railB) {
      const [rail, net] = railA ? [a.net, b.net] : [b.net, a.net];
      shunts.push({ c, net, rail, up: ctx.power(rail) });
    } else if (own.has(a.net) || own.has(b.net)) {
      const [inner, outer] = own.has(a.net) ? [a.net, b.net] : [b.net, a.net];
      series.push({ c, inner, outer });
    } else others.push(c);
  }
  return { shunts, series, others, rails, claims: new Map<string, Attached>(), taken: new Set<string>() };
}

interface Series {
  readonly c: Component;
  readonly inner: string;
  readonly outer: string;
}
interface Attached {
  readonly ser: Series | undefined;
  readonly shunts: readonly Shunt[];
  /** What its row needs room for. */
  readonly near: readonly Shunt[];
}

/**
 * What a pin's wire carries: the part in series and what hangs after it. In a circuit each part goes
 * to the first pin on its net; the others show the net's name.
 */
function attached(pin: NetPin, all: Classified, ctx: Ctx): Attached {
  if (!ctx.once) {
    const ser = all.series.find((x) => x.inner === pin.net);
    const out = ser ? ser.outer : pin.net;
    return { ser, shunts: all.shunts.filter((h) => h.net === out), near: all.shunts.filter((h) => h.net === out || h.net === pin.net) };
  }
  const had = all.claims.get(pin.num);
  if (had) return had;
  const free = (c: Component) => !all.taken.has(c.ref);
  const own = all.shunts.filter((h) => h.net === pin.net && free(h.c));
  // In series only when the pin's net ends there: with anything else on it, its name must show, and the
  // part goes on its own under the chip.
  const found = own.length || ctx.nodes(pin.net) > 2 ? undefined : all.series.find((x) => (x.inner === pin.net || x.outer === pin.net) && free(x.c));
  const ser = found && (found.inner === pin.net ? found : { c: found.c, inner: found.outer, outer: found.inner });
  const shunts = ser ? all.shunts.filter((h) => h.net === ser.outer && free(h.c)) : own;
  if (ser) all.taken.add(ser.c.ref);
  for (const h of shunts) all.taken.add(h.c.ref);
  const out = { ser, shunts, near: shunts };
  all.claims.set(pin.num, out);
  return out;
}

/** A vertical resistor's texts beside it, reference over value, on the side away from the part. */
function sideTexts(x: number, y: number, c?: Component) {
  // A button's plunger is on that side; so are a cell's sign, an LED's arrows and a thermistor's stroke.
  const d = c?.symbol === "button" || c?.symbol === "cell" || c?.symbol === "thermistor" ? 24 : c?.symbol === "led" ? 34 : 14;
  return { ref: { x: x + d, y: y + 36, anchor: "start" as const }, value: { x: x + d, y: y + 50, anchor: "start" as const } };
}

/**
 * From a pin's end at (x, y), going right: a series resistor, then a node with the shunts hanging
 * from it, then the label (lined up later). `node0` puts the node on the pin's end itself (the
 * bottom of an LDR).
 */
function chain(b: Block, x: number, y: number, net: string, series: { c: Component; inner: string; outer: string } | undefined, shunts: readonly Shunt[], node0 = false) {
  let s = 0;
  let cur = net;
  if (series) {
    b.wire(x, y, x + 20, y, net);
    const [p1, p2] = series.c.pins;
    const innerFirst = p1?.net === series.inner;
    const a = innerFirst ? p1 : p2;
    const z = innerFirst ? p2 : p1;
    b.sym(twoDef(series.c, false, a?.num ?? "1", z?.num ?? "2"), x + 20, y, series.c.ref, series.c.value, {
      ref: { x: x + 58, y: y - 12, anchor: "end" },
      value: { x: x + 62, y: y - 12, anchor: "start" },
    });
    s = 100;
    cur = series.outer;
  }
  // A button last: its texts are further out.
  const mine = shunts.filter((h) => h.net === cur).sort((p, q) => Number(p.c.symbol === "button") - Number(q.c.symbol === "button"));
  // A long value beside its resistor ("499R"): off the label.
  if (series && !mine.length && textWidth(series.c.value) > 22) {
    b.wire(x + s, y, x + s + 20, y, cur);
    s += 20;
  }
  if (mine.length) {
    const nx = node0 && !series ? x : x + s + 20;
    if (nx !== x + s) b.wire(x + s, y, nx, y, cur);
    // More than one on a node: side by side, 40 u apart; 60 with a long value or a wide symbol.
    const step = mine.slice(0, -1).some((h) => textWidth(h.c.value) > 22) || mine.some((h) => h.c.symbol === "thermistor") ? 60 : 40;
    mine.forEach((h, i) => {
      const hx = nx + i * step;
      if (i > 0) {
        b.wire(nx + (i - 1) * step, y, hx, y, cur);
        b.junctions.push({ x: nx + (i - 1) * step, y, net: cur, block: b.id });
      }
      const [p1, p2] = h.c.pins;
      const railPin = p1?.net === h.rail ? p1 : p2;
      const netPin = railPin === p1 ? p2 : p1;
      if (h.up) {
        b.sym(twoDef(h.c, true, railPin?.num ?? "1", netPin?.num ?? "2"), hx, y - 80, h.c.ref, h.c.value, sideTexts(hx, y - 80, h.c));
        b.power(h.rail, hx, y - 80);
      } else {
        b.sym(twoDef(h.c, true, netPin?.num ?? "1", railPin?.num ?? "2"), hx, y, h.c.ref, h.c.value, sideTexts(hx, y, h.c));
        b.power(h.rail, hx, y + 80);
      }
    });
    const last = nx + (mine.length - 1) * step;
    b.junctions.push({ x: node0 && !series && mine.length === 1 ? x : last, y, net: cur, block: b.id });
    s = last - x + 20;
    b.wire(last, y, x + s, y, cur);
  }
  b.end(cur, x, y, s);
}

function bus(c: Component, n: Netlist): "i2c" | "spi" | "uart" | "gpio" {
  const buses = c.pins.map((p) => n.nets.find((x) => x.name === p.net)?.bus);
  if (buses.includes("i2c")) return "i2c";
  if (buses.includes("spi")) return "spi";
  if (buses.includes("uart")) return "uart";
  return "gpio";
}

type Classified = ReturnType<typeof classify>;
/** The rows of one side of a box: a pin a row, with the room its resistors and supplies need. */
function sideRows(sig: readonly NetPin[], all: Classified, ctx: Ctx) {
  const right: (BoxPin | null)[] = [];
  const rows: { pin: NetPin; row: number }[] = [];
  let prevDown = false;
  let prevTied = false;
  for (const pin of sig) {
    const { ser, near: mine } = attached(pin, all, ctx);
    const out = ser ? ser.outer : pin.net;
    const up = mine.some((h) => h.up);
    const down = mine.some((h) => !h.up);
    // A pin tied to a rail: room for the symbol, over it (a supply's name) or under it (the ground).
    const tied = ctx.power(out) || ctx.ground(out);
    if (right.length) {
      const gap = Math.max(prevDown && up ? 10 : prevDown || up ? 6 : 1, ser ? 2 : 1, prevTied || ctx.power(out) ? 2 : 1);
      for (let i = 1; i < gap; i++) right.push(null);
    }
    rows.push({ pin, row: right.length });
    right.push({ num: pin.num, name: pin.name, type: pin.type });
    prevDown = down;
    prevTied = tied;
  }
  return { list: right, rows };
}

/** What hangs from the pins of a side, facing right; `x` is where the pins end. */
function sideWires(rows: readonly { pin: NetPin }[], def: SymbolDef, x: number, at: number, all: Classified, ctx: Ctx, b: Block) {
  for (const { pin } of rows) {
    const own = def.pins.find((q) => q.num === pin.num);
    if (!own) continue;
    const p = { x, y: own.y };
    // Línea P, P1: a pin tied to a rail: its symbol a step away, off the pin's number.
    if (ctx.power(pin.net) || ctx.ground(pin.net)) {
      b.wire(p.x, at + p.y, p.x + 20, at + p.y, pin.net);
      b.power(pin.net, p.x + 20, at + p.y);
      continue;
    }
    const { ser, shunts } = attached(pin, all, ctx);
    chain(b, p.x, at + p.y, pin.net, ser, shunts);
  }
  b.align();
}

/** What a sub-block drew, added to its block. */
function merge(b: Block, sub: Block) {
  b.symbols.push(...sub.symbols);
  b.wires.push(...sub.wires);
  b.junctions.push(...sub.junctions);
  b.labels.push(...sub.labels);
  b.ncs.push(...sub.ncs);
  b.notes.push(...sub.notes);
}

/** A chip, a module or a load: a box with its signals on the right, supply on top, ground below. */
function icBlock(c: Component, extras: readonly Component[], ctx: Ctx, b: Block, at = 0) {
  const all = classify(c, extras, ctx);
  const { others, rails } = all;
  const isLeft = (p: NetPin) => c.left?.includes(p.num) ?? false;
  const sig = c.pins.filter((p) => p.fn !== "VCC" && p.fn !== "GND");
  const right = sideRows(sig.filter((p) => !isLeft(p)), all, ctx);
  const left = sideRows(sig.filter(isLeft), all, ctx);
  const top = c.pins.filter((p) => p.fn === "VCC").map((p) => ({ num: p.num, name: p.name, type: p.type }));
  const bottom = c.pins.filter((p) => p.fn === "GND").map((p) => ({ num: p.num, name: p.name, type: p.type }));
  // Two supplies side by side, each with its name over it: "U2_EXT_VMOT" needs more room than "+3V3".
  const names = top.map((p) => c.pins.find((x) => x.num === p.num)?.net ?? "").filter((net) => ctx.power(net)).map((net) => textWidth(net, 9));
  const apart = Math.max(0, ...names.slice(1).map((n, i) => ((names[i] ?? 0) + n) / 2 + 4));
  const { def, w, h } = box(c.ref, { left: left.list, right: right.list, top, bottom }, 80, c.numbered, apart);
  b.sym(def, 0, at, c.ref, c.value);
  for (const p of def.pins) {
    const pin = c.pins.find((x) => x.num === p.num);
    if (!pin) continue;
    if (pin.fn === "VCC" || pin.fn === "GND") b.end(pin.net, p.x, at + p.y);
  }
  sideWires(right.rows, def, w + PIN_LEN, at, all, ctx, b);
  if (left.rows.length) {
    // The left side, built facing right and seen in a mirror.
    const sub = new Block(b.id, ctx, b.meta);
    sideWires(left.rows, def, PIN_LEN, at, all, ctx, sub);
    sub.mirror();
    merge(b, sub);
  }
  // A level shifter or another chip of the part: its own box under it.
  let y = at + h + PIN_LEN + 60;
  for (const o of others) {
    const sub = new Block(b.id, b.ctx, b.meta);
    icBlock(o, [], ctx, sub, 0);
    sub.title(`${o.ref}  ${o.value}`);
    const bb = sub.bbox();
    sub.move(snap(-bb.x), snap(y - bb.y));
    merge(b, sub);
    y += bb.h + 40;
  }
  // The capacitors between a supply and ground, in a row under the chip they serve.
  if (rails.length) {
    const top = snap(Math.max(y, b.bbox().y + b.bbox().h + 40));
    rails.forEach((r, i) => {
      const x = i * 80;
      const [p1, p2] = r.c.pins;
      const plus = p1?.net === r.plus ? p1 : p2;
      const minus = plus === p1 ? p2 : p1;
      b.sym(twoDef(r.c, true, plus?.num ?? "1", minus?.num ?? "2"), x, top, r.c.ref, r.c.value, sideTexts(x, top));
      b.power(r.plus, x, top);
      b.power(r.minus, x, top + 80);
    });
  }
  return w;
}

/** An LED: ground, the LED, its resistor, the label; all on one line. */
function ledBlock(c: Component, extras: readonly Component[], ctx: Ctx, b: Block) {
  const { series, shunts } = classify(c, extras, ctx);
  const anode = c.pins.find((p) => p.fn !== "GND") ?? c.pins[0];
  const cathode = c.pins.find((p) => p.fn === "GND") ?? c.pins[1];
  if (!anode || !cathode) return;
  b.sym(led(c.ref, anode.num, cathode.num, false), 0, 0, c.ref, c.value);
  b.end(cathode.net, 0, 0);
  const ser = series.find((x) => x.inner === anode.net);
  chain(
    b,
    80,
    0,
    anode.net,
    ser,
    shunts.filter((x) => x.net === (ser ? ser.outer : anode.net)),
  );
  b.align();
}

/** A button: ground, the switch, then its pull-up (if any) and the label. */
function buttonBlock(c: Component, extras: readonly Component[], ctx: Ctx, b: Block) {
  const { shunts } = classify(c, extras, ctx);
  const sig = c.pins.find((p) => p.fn !== "GND") ?? c.pins[0];
  const gnd = c.pins.find((p) => p.fn === "GND") ?? c.pins[1];
  if (!sig || !gnd) return;
  b.sym(button(c.ref, gnd.num, sig.num), 0, 0, c.ref, c.value);
  b.end(gnd.net, 0, 0);
  chain(
    b,
    80,
    0,
    sig.net,
    undefined,
    shunts.filter((x) => x.net === sig.net),
  );
  b.align();
}

/** A potentiometer: supply on top, ground below, the wiper to its label. */
function potBlock(c: Component, ctx: Ctx, b: Block) {
  const top = c.pins.find((p) => p.fn === "VCC");
  const bottom = c.pins.find((p) => p.fn === "GND");
  const wiper = c.pins.find((p) => p.fn !== "VCC" && p.fn !== "GND");
  if (!top || !bottom || !wiper) return;
  b.sym(pot(c.ref, top.num, bottom.num, wiper.num, "R"), 0, 0, c.ref, c.value);
  b.end(top.net, 0, 0);
  b.end(bottom.net, 0, 80);
  chain(b, 40, 40, wiper.net, undefined, []);
  b.align();
  void ctx;
}

/** A light divider: supply, the LDR, the node to its label with the fixed resistor to ground. */
function ldrBlock(c: Component, extras: readonly Component[], ctx: Ctx, b: Block) {
  const { shunts } = classify(c, extras, ctx);
  const vcc = c.pins.find((p) => p.fn === "VCC");
  const sig = c.pins.find((p) => p.fn !== "VCC");
  if (!vcc || !sig) return;
  b.sym(resistor(c.ref, true, vcc.num, sig.num, true), 0, 0, c.ref, c.value);
  b.end(vcc.net, 0, 0);
  chain(
    b,
    0,
    80,
    sig.net,
    undefined,
    shunts.filter((x) => x.net === sig.net),
    true,
  );
  b.align();
}

/** The I²C pull-ups: supply on top of each, its line out to the label, the lines stepping down. */
function pullupBlock(rs: readonly Component[], b: Block) {
  rs.forEach((c, i) => {
    const [p1, p2] = c.pins;
    if (!p1 || !p2) return;
    const rail = b.ctx.power(p1.net) ? p1 : p2;
    const line = rail === p1 ? p2 : p1;
    const x = -i * 100;
    const y = i * 20;
    b.sym(resistor(c.ref, true, rail.num, line.num), x, y, c.ref, c.value, { ref: { x: x - 14, y: y + 36, anchor: "end" }, value: { x: x - 14, y: y + 50, anchor: "end" } });
    b.power(rail.net, x, y);
    // Its line out to the right, under the ones before it, to the labels lined up at x = 40.
    b.wire(x, y + 80, 40, y + 80, line.net);
    b.pending.push({ x: 40, y: y + 80, s: 0, net: line.net });
  });
  b.align();
}

// ── The board ────────────────────────────────────────────────────────────────────────────────

const FN_ORDER = ["SDA", "SCL", "MOSI", "MISO", "SCK", "CS", "TX", "RX", "PWM", "ADC", "GPIO"];
const BUS_ORDER: readonly NetBus[] = ["i2c", "spi", "uart"];

/** Where a header pin is: its number on a 2×N header (the Pi's 1–40), or connector and position. */
export function headerPosition(board: Board | undefined, pin: string): string | undefined {
  if (!board) return undefined;
  for (const h of board.headers) {
    const i = h.pins.indexOf(pin);
    if (i < 0) continue;
    if (h.numbers) return h.numbers[i];
    if (/ odd$/.test(h.id)) return String(2 * i + 1);
    if (/ even$/.test(h.id)) return String(2 * i + 2);
    return `${h.id}-${i + 1}`;
  }
  return undefined;
}

function boardBlock(c: Component, n: Netlist, ctx: Ctx, b: Block, board: Board | undefined) {
  const odd = board?.headers.find((h) => / odd$/.test(h.id));
  const even = board?.headers.find((h) => / even$/.test(h.id));
  if (board && odd && even) {
    // A 2×N header (the Pi): every pin with its name; the unused ones not connected.
    const used = new Map(c.pins.filter((p) => p.board).map((p) => [p.board ?? "", p]));
    const power = (name: string) => c.pins.find((p) => p.name === name || (name === "3V3" && p.name === "3V3"));
    const firstOf = (name: string) => {
      const i = odd.pins.indexOf(name);
      const j = even.pins.indexOf(name);
      const a = i < 0 ? Infinity : 2 * i + 1;
      const z = j < 0 ? Infinity : 2 * j + 2;
      return Math.min(a, z);
    };
    const lastGnd = Math.max(...odd.pins.map((p, i) => (p === "GND" ? 2 * i + 1 : 0)), ...even.pins.map((p, i) => (p === "GND" ? 2 * i + 2 : 0)));
    const rails = new Map<number, NetPin | undefined>([
      [firstOf("3V3"), power("3V3")],
      [firstOf("5V"), power("5V")],
      [lastGnd, power("GND")],
    ]);
    // A used pin keeps the netlist's number (GPIO2); the supply and ground pins too (3V3, GND);
    // the rest go by their position. The position is drawn next to each.
    const pinOf = (name: string, num: number): BoxPin => {
      const u = used.get(name);
      const rail = rails.get(num);
      return { num: u ? u.num : rail ? rail.num : String(num), name: u ? u.name : name, type: u ? u.type : "passive", label: String(num) };
    };
    const { def } = header(
      c.ref,
      odd.pins.map((p, i) => pinOf(p, 2 * i + 1)),
      even.pins.map((p, i) => pinOf(p, 2 * i + 2)),
    );
    b.sym(def, 0, 0, c.ref, c.value);
    for (const p of def.pins) {
      const pos = Math.round(p.y / PITCH);
      const num = p.dir === "R" ? 2 * pos - 1 : 2 * pos;
      const name = (num % 2 ? odd.pins[(num - 1) / 2] : even.pins[num / 2 - 1]) ?? "";
      const u = used.get(name);
      const rail = rails.get(num);
      const out = p.dir === "R" ? -1 : 1; // the pin's end, away from the body
      if (u) b.end(u.net, p.x, p.y);
      else if (rail) {
        // The supply and ground pins: one of each, out a little, to their symbol.
        b.wire(p.x, p.y, p.x + out * 20, p.y, rail.net);
        b.power(rail.net, p.x + out * 20, p.y);
      } else b.ncs.push({ x: p.x, y: p.y, block: b.id });
    }
    // Labels on the left side point left: line them up on each side apart.
    const left = b.pending.filter((p) => p.x < 0);
    const right = b.pending.filter((p) => p.x >= 0);
    b.pending = right;
    b.align();
    for (const p of left) b.labels.push({ net: p.net, x: p.x, y: p.y, side: "left", block: b.id });
    return;
  }
  // Any other board: a box, its pins grouped by what they do.
  const signals = c.pins.filter((p) => p.fn !== "VCC" && p.fn !== "GND");
  const busOf = (p: NetPin) => ctx.bus(p.net);
  const onRight = (p: NetPin) => BUS_ORDER.includes(busOf(p));
  const byFn = (a: NetPin, z: NetPin) => ((FN_ORDER.indexOf(a.fn ?? "GPIO") + 99) % 99) - ((FN_ORDER.indexOf(z.fn ?? "GPIO") + 99) % 99) || a.name.localeCompare(z.name, "en", { numeric: true });
  const right: (BoxPin | null)[] = [];
  for (const g of BUS_ORDER) {
    const group = signals.filter((p) => busOf(p) === g).sort(byFn);
    if (!group.length) continue;
    if (right.length) right.push(null);
    right.push(...group.map((p) => ({ num: p.num, name: p.name, type: p.type, label: headerPosition(board, p.board ?? "") })));
  }
  const left = signals
    .filter((p) => !onRight(p))
    .sort(byFn)
    .map((p) => ({ num: p.num, name: p.name, type: p.type, label: headerPosition(board, p.board ?? "") }));
  const top = c.pins.filter((p) => p.fn === "VCC").map((p) => ({ num: p.num, name: p.name, type: "passive" as const }));
  const bottom = c.pins.filter((p) => p.fn === "GND").map((p) => ({ num: p.num, name: p.name, type: "passive" as const }));
  const { def } = box(c.ref, { left, right, top, bottom }, 140);
  b.sym(def, 0, 0, c.ref, c.value);
  for (const p of def.pins) {
    const pin = c.pins.find((x) => x.num === p.num);
    if (!pin) continue;
    if (p.dir === "R") {
      // A left-side pin: its label points left.
      if (ctx.power(pin.net) || ctx.ground(pin.net) || ctx.nodes(pin.net) < 2) b.end(pin.net, p.x, p.y);
      else b.labels.push({ net: pin.net, x: p.x, y: p.y, side: "left", block: b.id });
    } else b.end(pin.net, p.x, p.y);
  }
  b.align();
  void n;
}

// ── The sheet ────────────────────────────────────────────────────────────────────────────────

export interface LayoutOptions {
  /** Boards one beside the other (a wide screen) or one under the other (a phone, portrait paper). */
  readonly stack?: "row" | "column";
  readonly boardOf?: (id: string) => Board | undefined;
  /** The sheet with its frame and title block; without it, just the drawing (a part's page). */
  readonly title?: TitleInfo;
  /** Etapa 26.4: where the student moved each block: an offset from where FirmLab puts it. */
  readonly offsets?: Readonly<Record<string, readonly [number, number]>>;
}

export function layoutSchematic(n: Netlist, opts: LayoutOptions = {}): Sheet {
  const nets = new Map(n.nets.map((x) => [x.name, x]));
  const ctx: Ctx = {
    bus: (net) => nets.get(net)?.bus ?? "gpio",
    nodes: (net) => nets.get(net)?.nodes.length ?? 0,
    power: (net) => nets.get(net)?.bus === "power",
    ground: (net) => nets.get(net)?.bus === "gnd",
  };
  const blocks: Block[] = [];
  const panels: Block[][] = [];
  const boards = n.components.filter((c) => c.symbol === "board");
  for (const bc of boards) {
    const board = bc.board ?? "";
    const panel: Block[] = [];
    const center = new Block(board, ctx, { board });
    boardBlock(bc, n, ctx, center, opts.boardOf?.(board));
    center.title(`${bc.ref}  ${bc.value}`);
    const parts = n.components.filter((c) => c.board === board && c.part !== undefined && c.symbol !== "board");
    const extrasOf = (id: string) => n.components.filter((c) => c.block === id && c.part === undefined && c.symbol !== "board");
    const left: Block[] = [];
    const right: Block[] = [];
    // The I²C pull-ups first, at the top of the right column.
    const pullups = n.components.filter((c) => c.block === `i2c:${board}`);
    if (pullups.length) {
      const b = new Block(`i2c:${board}`, ctx, { board });
      pullupBlock(pullups, b);
      const onBoard = pullups.every((c) => c.note === "pullup-board");
      b.title(onBoard ? "I²C pull-ups (on the board)" : "I²C pull-ups");
      right.push(b);
    }
    const ORDER = ["i2c", "spi", "uart", "gpio"];
    const sorted = [...parts].sort((a, z) => ORDER.indexOf(bus(a, n)) - ORDER.indexOf(bus(z, n)));
    for (const c of sorted) {
      const b = new Block(c.part ?? c.ref, ctx, { part: c.part, board });
      const extras = extrasOf(c.part ?? "");
      if (c.symbol === "led") ledBlock(c, extras, ctx, b);
      else if (c.symbol === "button") buttonBlock(c, extras, ctx, b);
      else if (c.symbol === "pot") potBlock(c, ctx, b);
      else if (c.symbol === "ldr") ldrBlock(c, extras, ctx, b);
      else icBlock(c, extras, ctx, b);
      const kind = bus(c, n);
      const cs = c.pins.find((p) => p.fn === "CS")?.net;
      const addr = /@(0x[0-9A-F]+)/.exec(c.value)?.[1];
      const value = c.value.replace(/\s*@0x[0-9A-F]+$/, "");
      const line2 = kind === "i2c" ? `I²C ${addr ?? ""}`.trim() : kind === "spi" ? `SPI · ${cs ?? ""}` : kind === "uart" ? "UART" : undefined;
      b.title(`${c.ref}  ${value}`, line2);
      if (kind === "gpio") left.push(b);
      else {
        // Built facing right; in the right column it faces the board on its left.
        b.mirror();
        right.push(b);
      }
    }
    // Columns: the board in the middle, each column 60 u away from its labels.
    const cb = center.bbox();
    center.move(snap(-cb.x), 0);
    const cbb = center.bbox();
    const stack = (list: Block[], x: (bb: { x: number; w: number }) => number) => {
      let y = 0;
      for (const b of list) {
        const bb = b.bbox();
        b.place(x(bb), y);
        y += snap(bb.h) + 50;
      }
      return Math.max(0, y - 50);
    };
    const hl = stack(left, (bb) => cbb.x - 80 - bb.w);
    const hr = stack(right, () => cbb.x + cbb.w + 80);
    const boardTop = snap(Math.max(0, (Math.max(hl, hr) - cbb.h) / 2));
    center.place(cbb.x, boardTop);
    panel.push(center, ...left, ...right);
    panels.push(panel);
    blocks.push(...panel);
  }
  // Panels in a row or a column, 160 u apart.
  let at = 0;
  for (const panel of panels) {
    const bb = unionBox(panel.map((b) => b.bbox()));
    for (const b of panel) b.move(snap(opts.stack === "column" ? -bb.x : at - bb.x), snap(opts.stack === "column" ? at - bb.y : -bb.y));
    at += snap(opts.stack === "column" ? bb.h : bb.w) + 160;
  }
  // The student's moves (Etapa 26.4). The sheet is centred on FirmLab's own drawing, so a move
  // moves one block and not the rest; the paper grows to hold the moved ones.
  const auto = unionBox(blocks.map((b) => b.bbox()));
  for (const b of blocks) {
    const o = opts.offsets?.[b.id];
    if (o) b.move(snap(o[0]), snap(o[1]));
  }
  return sheetOf(n, blocks, ctx, opts, auto);
}

/** The blocks on their paper, with KiCad's power flags. `auto`: the drawing before the student's moves. */
function sheetOf(n: Netlist, blocks: readonly Block[], ctx: Ctx, opts: LayoutOptions, auto: { x: number; y: number; w: number; h: number }): Sheet {
  const nets = new Map(n.nets.map((x) => [x.name, x]));
  const content = unionBox(blocks.map((b) => b.bbox()));
  // The paper: the smallest that holds the drawing above the title block.
  let paper: Paper;
  if (opts.title) {
    const portrait = opts.stack === "column";
    const fits = PAPERS.map((p) => (portrait ? { ...p, w: p.h, h: p.w } : p)).find((p) => content.w + 2 * ORIGIN <= p.w && content.h + 2 * ORIGIN + TITLE_H <= p.h);
    const big = PAPERS[PAPERS.length - 1] ?? { name: "A1" as const, w: 6622, h: 4677 };
    const p = fits ?? (portrait ? { ...big, w: big.h, h: big.w } : big);
    paper = { name: fits ? p.name : "fit", portrait, w: Math.max(p.w, content.w + 2 * ORIGIN), h: Math.max(p.h, content.h + 2 * ORIGIN + TITLE_H) };
  } else paper = { name: "fit", portrait: false, w: snap(content.w + 40), h: snap(content.h + 40) };
  // On a sheet, FirmLab's drawing in the middle of the room above the title block, the moved
  // blocks kept inside the frame.
  const centre = (lo: number, room: number, autoLo: number, autoSize: number, allLo: number, allSize: number) => {
    let shift = Math.max(ORIGIN, (room - autoSize) / 2) - autoLo;
    shift = Math.min(shift, room - ORIGIN - (allLo + allSize));
    return Math.max(shift, lo - allLo);
  };
  const dx = opts.title ? centre(ORIGIN, paper.w, auto.x, auto.w, content.x, content.w) : 20 - content.x;
  const dy = opts.title ? centre(ORIGIN, paper.h - TITLE_H, auto.y, auto.h, content.y, content.h) : 20 - content.y;
  for (const b of blocks) b.move(snap(dx), snap(dy));

  const byRef = new Map(n.components.map((c) => [c.ref, c]));
  const symbols = blocks.flatMap((b) => b.symbols).map((s): Placed => {
    const c = s.def.power ? undefined : byRef.get(s.ref);
    return c?.footprint ? { ...s, footprint: c.footprint, ...(c.librarySymbol ? { librarySymbol: c.librarySymbol } : {}) } : s;
  });
  // A power flag on each supply and ground, under the drawing, for KiCad's checks.
  // A net that a regulator already feeds needs none (Línea P: two outputs on a net is an error).
  const fed = new Set(n.components.flatMap((c) => c.pins.filter((p) => p.type === "power_out").map((p) => p.net)));
  const rails = [...new Set(symbols.filter((s) => s.def.power).map((s) => s.value))].filter((net) => !fed.has(net)).sort();
  const flagY = snap(paper.h - MARGIN - 60);
  const flags: Placed[] = rails.map((_, i) => ({ def: powerFlag(), x: snap(MARGIN + 60 + i * 120), y: flagY, ref: `#FLG0${i + 1}`, value: "PWR_FLAG", block: "flags" }));
  const flagRails: Placed[] = rails.map((net, i) => ({ def: powerSymbol(net, nets.get(net)?.bus === "gnd"), x: snap(MARGIN + 60 + i * 120), y: flagY, ref: "#PWR", value: net, block: "flags" }));
  // And on a chip's supply that comes through a resistor: no symbol there, so by its name.
  const named = ctx.once ? n.nets.filter((x) => !ctx.power(x.name) && !ctx.ground(x.name) && !fed.has(x.name) && x.nodes.some((q) => byRef.get(q.ref)?.pins.some((p) => p.num === q.pin && p.type === "power_in"))) : [];
  const flagLabels = named.map((net, i): NetLabelAt => ({ net: net.name, x: snap(MARGIN + 60 + (rails.length + i) * 120), y: flagY, side: "right", block: "flags" }));
  flags.push(...flagLabels.map((l, i): Placed => ({ def: powerFlag(), x: l.x, y: l.y, ref: `#FLG0${rails.length + i + 1}`, value: "PWR_FLAG", block: "flags" })));
  const blockBoxes = blocks.map((b) => {
    const bb = b.bbox();
    return { id: b.id, x: bb.x, y: bb.y, w: bb.w, h: bb.h, ...(b.meta.part ? { part: b.meta.part } : {}), ...(b.meta.board ? { board: b.meta.board } : {}) };
  });
  const drawing: Drawing = {
    paper,
    ...(opts.title ? { title: opts.title } : {}),
    symbols,
    wires: blocks.flatMap((b) => b.wires),
    junctions: blocks.flatMap((b) => b.junctions),
    labels: blocks.flatMap((b) => b.labels),
    noConnects: blocks.flatMap((b) => b.ncs),
    notes: blocks.flatMap((b) => b.notes),
    blocks: blockBoxes,
    flags: [...flagRails, ...flags],
    ...(flagLabels.length ? { flagLabels } : {}),
  };
  return toSheet(drawing, ctx);
}

// ── A circuit: chips with what goes around each (Línea P, P4) ───────────────────────────────

/** One group of a circuit: its first component in the middle, the rest where they connect to it. */
export interface CircuitGroup {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  readonly refs: readonly string[];
}

/** A two-terminal part on its own, lying down, with a label or a supply at each end. */
function lying(c: Component, b: Block, x: number, y: number) {
  const [p1, p2] = c.pins;
  if (!p1 || !p2) return;
  // An LED's arrows are over it: its texts go under.
  const ty = c.symbol === "led" ? y + 26 : y - 18;
  b.sym(twoDef(c, false, p1.num, p2.num), x, y, c.ref, c.value, { ref: { x: x + 38, y: ty, anchor: "end" }, value: { x: x + 42, y: ty, anchor: "start" } });
  for (const [pin, at, side] of [
    [p1, x, "left"],
    [p2, x + 80, "right"],
  ] as const) {
    if (b.ctx.power(pin.net) || b.ctx.ground(pin.net)) b.power(pin.net, at, y);
    else if (b.ctx.nodes(pin.net) < 2) b.ncs.push({ x: at, y, block: b.id });
    else b.labels.push({ net: pin.net, x: at, y, side, block: b.id });
  }
}

/** A two-terminal part in the middle of its group: a divider's upper half, a battery, a coil. */
function standing(c: Component, extras: readonly Component[], ctx: Ctx, b: Block) {
  const { shunts } = classify(c, extras, ctx);
  const isRail = (p: NetPin) => ctx.power(p.net) || ctx.ground(p.net);
  const top = c.pins.find((p) => ctx.power(p.net)) ?? c.pins.find((p) => !ctx.ground(p.net)) ?? c.pins[0];
  const bottom = c.pins.find((p) => p !== top);
  if (!top || !bottom) return;
  if (!isRail(top) && !isRail(bottom)) return lying(c, b, 0, 0);
  b.sym(twoDef(c, true, top.num, bottom.num), 0, 0, c.ref, c.value, sideTexts(0, 0));
  if (isRail(top)) b.power(top.net, 0, 0);
  else chain(b, 0, 0, top.net, undefined, shunts.filter((x) => x.net === top.net));
  if (isRail(bottom)) b.power(bottom.net, 0, 80);
  else chain(b, 0, 80, bottom.net, undefined, shunts.filter((x) => x.net === bottom.net), true);
  b.align();
}

/** A transistor used as a switch: its gate to the left, what it switches above and below. */
function fetBlock(c: Component, extras: readonly Component[], ctx: Ctx, b: Block) {
  const all = classify(c, extras, ctx);
  const pin = (name: string) => c.pins.find((p) => p.name === name);
  const [g, s, d] = [pin("G"), pin("S"), pin("D")];
  if (!g || !s || !d) return;
  const def = mosfet(c.ref, c.symbol === "pmos" ? "p" : "n", { g: g.num, s: s.num, d: d.num });
  b.sym(def, 0, 0, c.ref, c.value, { ref: { x: 72, y: 36, anchor: "start" }, value: { x: 72, y: 50, anchor: "start" } });
  const hang = (p: NetPin, target: Block, x: number, y: number) => {
    const { ser, shunts } = attached(p, all, ctx);
    chain(target, x, y, p.net, ser, shunts);
  };
  const gate = new Block(b.id, ctx, b.meta);
  hang(g, gate, 0, 40);
  gate.align();
  gate.mirror();
  merge(b, gate);
  for (const p of def.pins.filter((q) => q.dir !== "R")) {
    const mine = p.num === s.num ? s : d;
    // A supply points up and the ground down: under or over the transistor, a step to the side.
    if ((ctx.power(mine.net) && p.dir !== "D") || (ctx.ground(mine.net) && p.dir === "D")) {
      const y = p.y + (p.dir === "D" ? -20 : 20);
      b.wire(p.x, p.y, p.x, y, mine.net);
      b.wire(p.x, y, p.x + 40, y, mine.net);
      b.power(mine.net, p.x + 40, y);
    } else if (ctx.power(mine.net) || ctx.ground(mine.net)) b.power(mine.net, p.x, p.y);
    else {
      // Out of the way of the part's own texts, then to the right.
      const y = p.y + (p.dir === "D" ? -20 : 20);
      b.wire(p.x, p.y, p.x, y, mine.net);
      hang(mine, b, p.x, y);
    }
  }
  b.align();
}

/** A circuit on a sheet: its groups in rows, in order, as wide as the paper allows. */
export function layoutCircuit(n: Netlist, groups: readonly CircuitGroup[], opts: LayoutOptions & { readonly width?: number } = {}): Sheet {
  const nets = new Map(n.nets.map((x) => [x.name, x]));
  const ctx: Ctx = {
    bus: (net) => nets.get(net)?.bus ?? "gpio",
    nodes: (net) => nets.get(net)?.nodes.length ?? 0,
    power: (net) => nets.get(net)?.bus === "power",
    ground: (net) => nets.get(net)?.bus === "gnd",
    once: true,
  };
  const byRef = new Map(n.components.map((c) => [c.ref, c]));
  const blocks = groups.map((group) => {
    const b = new Block(group.id, ctx, {});
    const [main, ...extras] = group.refs.flatMap((ref) => byRef.get(ref) ?? []);
    if (!main) return b;
    if (main.symbol === "nmos" || main.symbol === "pmos") fetBlock(main, extras.filter(isTwo), ctx, b);
    else if (isTwo(main)) standing(main, extras.filter(isTwo), ctx, b);
    else icBlock(main, extras.filter(isTwo), ctx, b);
    // What was not next to a pin of the first: on its own, under it.
    const drawn = new Set(b.symbols.map((s) => s.ref));
    let y = snap(b.bbox().y + b.bbox().h + 70);
    let x = snap(b.bbox().x);
    const x0 = x;
    for (const c of extras.filter((e) => !drawn.has(e.ref))) {
      const sub = new Block(b.id, ctx, b.meta);
      if (c.symbol === "nmos" || c.symbol === "pmos") fetBlock(c, [], ctx, sub);
      else if (isTwo(c)) standing(c, [], ctx, sub);
      else icBlock(c, [], ctx, sub);
      const bb = sub.bbox();
      if (x > x0 && x + bb.w > x0 + 700) {
        x = x0;
        y = snap(b.bbox().y + b.bbox().h + 50);
      }
      sub.move(snap(x - bb.x), snap(y - bb.y));
      x += snap(bb.w) + 50;
      merge(b, sub);
    }
    b.title(main.numbered ? `${main.ref}  ${main.value}` : group.title, main.numbered ? group.title : group.note);
    return b;
  });
  const width = opts.width ?? 2000;
  let x = 0;
  let y = 0;
  let row = 0;
  for (const b of blocks) {
    const bb = b.bbox();
    if (x > 0 && x + bb.w > width) {
      x = 0;
      y += snap(row) + 80;
      row = 0;
    }
    b.place(x, y);
    x += snap(bb.w) + 100;
    row = Math.max(row, bb.h);
  }
  return sheetOf(n, blocks, ctx, opts, unionBox(blocks.map((b) => b.bbox())));
}

function unionBox(list: readonly { x: number; y: number; w: number; h: number }[]) {
  if (!list.length) return { x: 0, y: 0, w: 0, h: 0 };
  const x = Math.min(...list.map((b) => b.x));
  const y = Math.min(...list.map((b) => b.y));
  return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y };
}

/** The drawing as plain shapes for the page. */
function toSheet(d: Drawing, ctx: Ctx): Sheet {
  const items: Item[] = [];
  const boxes = new Map<string, { x: number; y: number; w: number; h: number; part?: string; board?: string }>();
  const { w: W, h: H } = d.paper;
  if (d.title) {
    // The frame and the title block, as on a KiCad sheet.
    items.push({ kind: "rect", n: [MARGIN / 2, MARGIN / 2, W - MARGIN, H - MARGIN], role: "frame" });
    const tx = W - MARGIN / 2 - TITLE_W;
    const ty = H - MARGIN / 2 - TITLE_H;
    items.push(
      { kind: "rect", n: [tx, ty, TITLE_W, TITLE_H], role: "frame" },
      { kind: "line", n: [tx, ty + 110, tx + TITLE_W, ty + 110], role: "frame" },
      { kind: "line", n: [tx, ty + 180, tx + TITLE_W, ty + 180], role: "frame" },
      { kind: "line", n: [tx + 420, ty + 110, tx + 420, ty + TITLE_H], role: "frame" },
      { kind: "line", n: [tx + 760, ty + 110, tx + 760, ty + TITLE_H], role: "frame" },
      { kind: "text", n: [tx + 14, ty + 30], text: "Title", size: 9, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 14, ty + 80], text: d.title.title, size: 24, anchor: "start", role: "frame", bold: true },
      { kind: "text", n: [tx + 14, ty + 132], text: "Date", size: 9, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 14, ty + 162], text: d.title.date, size: 14, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 434, ty + 132], text: "Rev", size: 9, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 434, ty + 162], text: d.title.rev, size: 14, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 774, ty + 132], text: "Size · Sheet", size: 9, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 774, ty + 162], text: `${d.paper.name === "fit" ? "—" : d.paper.name} · 1/1`, size: 14, anchor: "start", role: "frame" },
      { kind: "text", n: [tx + 14, ty + 226], text: d.title.company ?? "FirmLab", size: 14, anchor: "start", role: "frame" },
    );
  }
  for (const s of d.symbols) {
    const base = { ref: s.ref, ...(s.part ? { part: s.part } : {}), block: s.block };
    const powerBus: NetBus | undefined = s.def.power ? (ctx.ground(s.value) ? "gnd" : "power") : undefined;
    for (const g of s.def.gfx) {
      const glyph = { ...base, role: (g.t === "rect" && !s.def.power ? "body" : "glyph") as Item["role"], ...(powerBus ? { bus: powerBus } : {}) };
      if (g.t === "rect") items.push({ ...glyph, kind: "rect", n: [s.x + g.x, s.y + g.y, g.w, g.h], ...(g.fill ? { fill: true } : {}) });
      else if (g.t === "line")
        for (let i = 0; i + 3 < g.pts.length; i += 2)
          items.push({ ...glyph, kind: "line", n: [s.x + (g.pts[i] ?? 0), s.y + (g.pts[i + 1] ?? 0), s.x + (g.pts[i + 2] ?? 0), s.y + (g.pts[i + 3] ?? 0)] });
      else if (g.t === "poly") items.push({ ...glyph, kind: "poly", n: g.pts.map((v, i) => v + (i % 2 ? s.y : s.x)), ...(g.fill ? { fill: true } : {}) });
      else if (g.t === "circle") items.push({ ...glyph, kind: "circle", n: [s.x + g.cx, s.y + g.cy, g.r], ...(g.fill ? { fill: true } : {}) });
      else items.push({ ...base, role: "body", kind: "text", n: [s.x + g.x, s.y + g.y], text: g.text, size: g.size, anchor: g.anchor });
    }
    for (const p of s.def.pins) {
      if (!p.len) continue;
      const [dx, dy] = DIR[p.dir];
      items.push({ ...base, kind: "line", n: [s.x + p.x, s.y + p.y, s.x + p.x + dx * p.len, s.y + p.y + dy * p.len], role: "pin" });
    }
    if (s.refText) items.push({ ...base, kind: "text", n: [s.refText.x, s.refText.y], text: s.ref, size: 9, anchor: s.refText.anchor, role: "value" });
    if (s.valueText)
      items.push({ ...base, kind: "text", n: [s.valueText.x, s.valueText.y], text: s.value, size: 9, anchor: s.valueText.anchor, role: "value", ...(powerBus ? { bus: powerBus } : {}) });
    if (!s.def.power) {
      const pts = symbolExtent({ ...s, refText: undefined, valueText: undefined });
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      boxes.set(s.ref, { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y, ...(s.part ? { part: s.part } : {}), ...(s.board ? { board: s.board } : {}) });
    }
  }
  // Pins take their net's colour: the wire or label at their end says which.
  const netAt = new Map<string, string>();
  for (const w of d.wires) {
    netAt.set(`${w.x1},${w.y1}`, w.net);
    netAt.set(`${w.x2},${w.y2}`, w.net);
  }
  for (const l of d.labels) netAt.set(`${l.x},${l.y}`, l.net);
  for (const s of d.symbols) if (s.def.power) netAt.set(`${s.x},${s.y}`, s.value);
  for (const it of items) {
    if (it.role !== "pin") continue;
    const net = netAt.get(`${it.n[0]},${it.n[1]}`);
    if (net) Object.assign(it, { net, bus: ctx.bus(net) });
  }
  for (const w of d.wires) items.push({ kind: "line", n: [w.x1, w.y1, w.x2, w.y2], role: "wire", net: w.net, bus: ctx.bus(w.net), block: w.block });
  for (const j of d.junctions) items.push({ kind: "circle", n: [j.x, j.y, 3], role: "wire", fill: true, net: j.net, bus: ctx.bus(j.net), block: j.block });
  for (const nc of d.noConnects)
    items.push(
      { kind: "line", n: [nc.x - 5, nc.y - 5, nc.x + 5, nc.y + 5], role: "glyph", block: nc.block },
      { kind: "line", n: [nc.x - 5, nc.y + 5, nc.x + 5, nc.y - 5], role: "glyph", block: nc.block },
    );
  const labels: LabelSpot[] = [];
  for (const l of d.labels) {
    const bus = ctx.bus(l.net);
    labels.push({ net: l.net, bus, x: l.x, y: l.y, side: l.side });
    const w = labelWidth(l.net);
    const dd = l.side === "right" ? 1 : -1;
    const x2 = l.x + dd * 8;
    const x3 = l.x + dd * (8 + w);
    items.push({ kind: "poly", n: [l.x, l.y, x2, l.y - 8, x3, l.y - 8, x3, l.y + 8, x2, l.y + 8], role: "label", net: l.net, bus, block: l.block });
    items.push({ kind: "text", n: [x2 + dd * 5, l.y + 3.5], text: l.net, anchor: l.side === "right" ? "start" : "end", size: TEXT, role: "label", net: l.net, bus, block: l.block });
  }
  for (const nt of d.notes) {
    const block = d.blocks.find((b) => b.id === nt.block);
    items.push({
      kind: "text",
      n: [nt.x, nt.y],
      text: nt.text,
      size: nt.size,
      anchor: nt.anchor,
      role: nt.bold ? "title" : "value",
      ...(nt.bold ? { bold: true } : {}),
      block: nt.block,
      ...(block?.part ? { part: block.part } : {}),
    });
  }
  return { width: d.paper.w, height: d.paper.h, items, labels, boxes, drawing: d };
}

/** For a two-row symbol's title (a resistor's "R3 4,7k"): the pitch the pins keep. */
export const PIN_PITCH = PITCH;
