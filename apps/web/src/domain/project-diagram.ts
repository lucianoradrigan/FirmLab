import type { ProjectState } from "./integration";
import type { Netlist, NetBus } from "./schematic/netlist";

// Etapa 13.6, rehecho en la Etapa 26.1: where each box and line of the project's diagram goes.
// Boards in a row, links as arcs above it. Under each board a rail, and each of its parts on its
// own branch off the rail (never hanging from the part before it), the branch in its bus's colour
// with the pins written out in full ("SDA→8 · SCL→9"), grouped by bus (I²C, SPI, UART, then the
// rest). What each branch says comes from the netlist (diagramConnections), like every other view.
// Pure numbers in SVG user units; the component (features/integration/ProjectDiagram) draws them.

export interface Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Edge {
  readonly id: string;
  /** An SVG path. */
  readonly d: string;
  /** Where its label goes. */
  readonly lx: number;
  readonly ly: number;
}
export interface PartBox extends Box {
  readonly board: string;
}
export interface Wire extends Edge {
  readonly part: string;
  readonly bus: NetBus;
  /** The pins, "SDA→8 · SCL→9". */
  readonly text: string;
}
export interface Diagram {
  readonly width: number;
  readonly height: number;
  readonly boards: readonly Box[];
  readonly parts: readonly PartBox[];
  readonly links: readonly (Edge & { readonly index: number })[];
  /** One branch per part, from its board's rail. */
  readonly wires: readonly Wire[];
  /** One rail per board with parts: an SVG path. */
  readonly rails: readonly { readonly board: string; readonly d: string }[];
}

/** What a part's branch says: its bus, and each signal with the board pin it goes to. */
export interface PartConnection {
  readonly bus: NetBus;
  readonly pins: readonly { readonly signal: string; readonly pin: string; readonly net: string }[];
  /** The supply it takes (3.3, 5), or none (an LED, a button). */
  readonly volts?: number;
}

const BOARD = { w: 190, h: 64, gap: 60 };
const PART = { w: 160, h: 46, gap: 22 };
const PAD = 16;
const ARC = 30;
const RAIL = 22; // from the board's left edge
/** About the width of a character of the 11 px monospace label. */
const CHAR = 6.8;
const ORDER: readonly NetBus[] = ["i2c", "spi", "uart", "adc", "pwm", "gpio", "power", "gnd"];

/** The text on a branch. */
export const branchText = (c: PartConnection | undefined): string => (c ? c.pins.map((p) => `${p.signal}→${p.pin}`).join(" · ") : "");

/**
 * Each part's connection, from the netlist: its signal pins, the net each one is on, the board pin
 * of that net (as the board labels it), and the part's main bus (the most specific of its nets).
 */
export function diagramConnections(p: ProjectState, n: Netlist, pinLabel: (board: string, pin: string) => string): Map<string, PartConnection> {
  const byNet = new Map<string, { board: string; pin: string }>();
  for (const [key, net] of n.pinNets) {
    const [board = "", pin = ""] = key.split("|");
    if (!byNet.has(net)) byNet.set(net, { board, pin });
  }
  const busOf = new Map(n.nets.map((x) => [x.name, x.bus]));
  const voltsOf = new Map(n.nets.map((x) => [x.name, x.volts]));
  const out = new Map<string, PartConnection>();
  for (const part of p.parts ?? []) {
    const comp = n.components.find((c) => c.part === part.id);
    if (!comp) continue;
    const pins: { signal: string; pin: string; net: string }[] = [];
    let bus: NetBus = "gpio";
    let volts: number | undefined;
    for (const pin of comp.pins) {
      if (pin.fn === "VCC") volts = voltsOf.get(pin.net);
      if (pin.fn === "VCC" || pin.fn === "GND") continue;
      // The board pin: the part's own signal on the pin's net, or the far side of its resistor.
      const signal = part.pins[pin.name];
      if (!signal) continue;
      const where = n.pinNets.get(`${part.board}|${signal}`);
      const b = where ? byNet.get(where) : undefined;
      pins.push({ signal: pin.name, pin: b ? pinLabel(b.board, b.pin) : pinLabel(part.board, signal), net: where ?? pin.net });
      const nb = (where ? busOf.get(where) : undefined) ?? "gpio";
      if (ORDER.indexOf(nb) < ORDER.indexOf(bus)) bus = nb;
    }
    out.set(part.id, { bus, pins, ...(volts !== undefined ? { volts } : {}) });
  }
  return out;
}

export function layoutDiagram(p: ProjectState, conn: ReadonlyMap<string, PartConnection> = new Map()): Diagram {
  const arcs = p.links.length;
  const top = PAD + (arcs ? ARC + 14 * Math.min(arcs, 4) : 0);
  // Each board's column is as wide as its longest branch label needs.
  const widths = p.boards.map((id) => {
    const longest = Math.max(0, ...(p.parts ?? []).filter((x) => x.board === id).map((x) => branchText(conn.get(x.id)).length));
    return Math.max(BOARD.w, RAIL + 18 + longest * CHAR + 18 + PART.w);
  });
  let x = PAD;
  const boards = p.boards.map((id, i) => {
    const b = { id, x, y: top, w: BOARD.w, h: BOARD.h };
    x += (widths[i] ?? BOARD.w) + BOARD.gap;
    return b;
  });
  const at = new Map(boards.map((b) => [b.id, b]));
  const rank = (id: string) => ORDER.indexOf(conn.get(id)?.bus ?? "gpio");
  const parts: PartBox[] = [];
  const wires: Wire[] = [];
  const rails: { board: string; d: string }[] = [];
  for (const b of boards) {
    const mine = (p.parts ?? [])
      .map((part, i) => ({ part, i }))
      .filter(({ part }) => part.board === b.id)
      .sort((u, v) => rank(u.part.id) - rank(v.part.id) || u.i - v.i)
      .map(({ part }) => part);
    if (!mine.length) continue;
    const railX = b.x + RAIL;
    const longest = Math.max(0, ...mine.map((m) => branchText(conn.get(m.id)).length));
    const px = railX + 18 + longest * CHAR + 18;
    let y = b.y + b.h + PART.gap + 10;
    let last = y;
    for (const part of mine) {
      const box = { id: part.id, board: b.id, x: px, y, w: PART.w, h: PART.h };
      parts.push(box);
      const mid = y + PART.h / 2;
      const c = conn.get(part.id);
      wires.push({ id: `wire-${part.id}`, part: part.id, bus: c?.bus ?? "gpio", text: branchText(c), d: `M ${railX} ${mid} H ${px}`, lx: railX + 12, ly: mid - 6 });
      last = mid;
      y += PART.h + PART.gap;
    }
    rails.push({ board: b.id, d: `M ${railX} ${b.y + b.h} V ${last}` });
  }
  const links: (Edge & { index: number })[] = [];
  p.links.forEach((l, index) => {
    const a = at.get(l.from);
    const b = at.get(l.to);
    if (!a || !b || a === b) return;
    const x1 = a.x + a.w / 2 + (index % 3) * 12 - 12;
    const x2 = b.x + b.w / 2 - (index % 3) * 12 + 12;
    // A cubic's peak is 3/4 of the way to its control points: each arc rises one lane higher.
    const peak = ARC + (index % 4) * 14;
    const cy = top - peak / 0.75;
    links.push({ id: `link-${index}`, index, d: `M ${x1} ${top} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${top}`, lx: (x1 + x2) / 2, ly: top - peak - 3 });
  });
  const right = Math.max(...boards.map((b) => b.x + b.w), ...parts.map((q) => q.x + q.w), 0) + PAD;
  const bottom = Math.max(...boards.map((b) => b.y + b.h), ...parts.map((q) => q.y + q.h), 0) + PAD;
  return { width: Math.max(right, 200), height: Math.max(bottom, 100), boards, parts, links, wires, rails };
}
