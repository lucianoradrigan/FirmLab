import type { PinType } from "./netlist";

// Etapa 26.3: FirmLab's own schematic symbols, drawn here (none is copied from KiCad's library, which
// is CC-BY-SA): a box for a chip or a board with its pins grouped by side, a 2×20 header for the
// Pi, IEC resistors, an LED, a push button, a potentiometer, an LDR, the supply and ground symbols
// and KiCad's power flag. One description serves the page (SVG, PDF) and the KiCad file.
//
// Units: 1 u = 0.127 mm. Every connection point is on the 10 u grid (1.27 mm, KiCad's default) and
// pins are 20 u apart (2.54 mm). Local coordinates have y going down, as on the page.

export const GRID = 10;
export const PITCH = 20;
export const PIN_LEN = 20;
/** The size of a pin's or a label's text (1.27 mm in KiCad). */
export const TEXT = 10;
/** About the width of a character of the 10 u text (Helvetica, mixed case). */
export const CHAR = 6.2;

/** Which way a pin goes from its connection point to the body. */
export type Dir = "L" | "R" | "U" | "D";
export const DIR: Readonly<Record<Dir, readonly [number, number]>> = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };

export type Gfx =
  | { readonly t: "rect"; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly fill?: boolean }
  | { readonly t: "line"; readonly pts: readonly number[] }
  | { readonly t: "poly"; readonly pts: readonly number[]; readonly fill?: boolean }
  | { readonly t: "circle"; readonly cx: number; readonly cy: number; readonly r: number; readonly fill?: boolean }
  /** pin: a pin's name or number, drawn by KiCad itself from the pin (not exported as graphics). */
  | {
      readonly t: "text";
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly size: number;
      readonly anchor: "start" | "middle" | "end";
      readonly pin?: boolean;
      readonly bold?: boolean;
    };

export interface SymPin {
  readonly num: string;
  readonly name: string;
  readonly type: PinType;
  /** The connection point. */
  readonly x: number;
  readonly y: number;
  readonly dir: Dir;
  readonly len: number;
  readonly hidden?: boolean;
}
export interface SymbolDef {
  /** Its name in the file's library ("R3", "A1", "+3V3", "GND", "PWR_FLAG"). */
  readonly id: string;
  readonly gfx: readonly Gfx[];
  readonly pins: readonly SymPin[];
  /** A supply or ground: its value names the net. */
  readonly power?: boolean;
  /** Pin names and numbers drawn by KiCad (a chip or a board), or hidden (a resistor). */
  readonly showNames: boolean;
  readonly showNumbers: boolean;
  /** Where the reference and value go, relative to the symbol. */
  readonly refAt: readonly [number, number];
  readonly valueAt: readonly [number, number];
}

export const textWidth = (text: string, size = TEXT): number => text.length * size * (CHAR / TEXT);
export const snap = (v: number): number => Math.round(v / GRID) * GRID;
export const snapUp = (v: number): number => Math.ceil(v / GRID) * GRID;

// ── Two-terminal parts: the connection points 80 u apart (10.16 mm), horizontal or vertical ──────

/** The pins of a two-terminal symbol: `a` at the origin, `b` 80 u right (h) or down (v). */
function twoPins(vertical: boolean, a: { num: string; name: string }, b: { num: string; name: string }): SymPin[] {
  return [
    { ...a, type: "passive", x: 0, y: 0, dir: vertical ? "D" : "R", len: PIN_LEN },
    { ...b, type: "passive", x: vertical ? 0 : 80, y: vertical ? 80 : 0, dir: vertical ? "U" : "L", len: PIN_LEN },
  ];
}

/** IEC resistor: a rectangle. `light` adds the two arrows of an LDR. */
export function resistor(id: string, vertical: boolean, a: string, b: string, light = false): SymbolDef {
  const gfx: Gfx[] = [vertical ? { t: "rect", x: -8, y: 20, w: 16, h: 40 } : { t: "rect", x: 20, y: -8, w: 40, h: 16 }];
  if (light) {
    // Two arrows coming in from the upper left (from the side, when vertical).
    for (const k of [0, 12]) {
      const [x, y] = vertical ? [-30, 26 + k] : [26 + k, -30];
      const [ex, ey] = vertical ? [-12, 36 + k] : [36 + k, -12];
      gfx.push({ t: "line", pts: [x, y, ex, ey] }, { t: "poly", pts: vertical ? [ex, ey, ex - 7, ey - 1, ex - 3, ey - 6] : [ex, ey, ex - 1, ey - 7, ex - 6, ey - 3], fill: true });
    }
  }
  return {
    id,
    gfx,
    pins: twoPins(vertical, { num: a, name: a }, { num: b, name: b }),
    showNames: false,
    showNumbers: false,
    refAt: vertical ? [14, 36] : [40, -14],
    valueAt: vertical ? [14, 50] : [40, 26],
  };
}

/** A capacitor, not polarised: two plates across the line (IEC 60617). */
export function capacitor(id: string, vertical: boolean, a: string, b: string): SymbolDef {
  const across = (at: number) => (vertical ? [-10, at, 10, at] : [at, -10, at, 10]);
  const along = (from: number, to: number) => (vertical ? [0, from, 0, to] : [from, 0, to, 0]);
  return {
    id,
    gfx: [along(20, 37), across(37), across(43), along(43, 60)].map((pts) => ({ t: "line", pts })),
    pins: twoPins(vertical, { num: a, name: a }, { num: b, name: b }),
    showNames: false,
    showNumbers: false,
    refAt: vertical ? [14, 36] : [40, -14],
    valueAt: vertical ? [14, 50] : [40, 26],
  };
}

/** LED: anode at `anodeAt` ("a": the origin, "b": the far end); the triangle points to the cathode. */
export function led(id: string, anodeNum: string, cathodeNum: string, anodeAtOrigin: boolean): SymbolDef {
  // Horizontal, 80 u: the triangle between 28 and 52, the bar on the cathode side.
  const [ta, tb] = anodeAtOrigin ? [28, 52] : [52, 28];
  const gfx: Gfx[] = [
    { t: "line", pts: [20, 0, 28, 0] },
    { t: "line", pts: [52, 0, 60, 0] },
    { t: "poly", pts: [ta, -10, ta, 10, tb, 0] },
    { t: "line", pts: [tb, -10, tb, 10] },
  ];
  // Light going out, up and away.
  for (const k of [0, 10]) gfx.push({ t: "line", pts: [34 + k, -14, 42 + k, -24] }, { t: "poly", pts: [42 + k, -24, 36 + k, -22, 41 + k, -18], fill: true });
  const a = { num: anodeNum, name: "A" };
  const k = { num: cathodeNum, name: "K" };
  return { id, gfx, pins: twoPins(false, anodeAtOrigin ? a : k, anodeAtOrigin ? k : a), showNames: false, showNumbers: false, refAt: [40, -30], valueAt: [40, 26] };
}

/** Push button, normally open. */
export function button(id: string, a: string, b: string): SymbolDef {
  return {
    id,
    gfx: [
      { t: "line", pts: [20, 0, 30, 0] },
      { t: "line", pts: [50, 0, 60, 0] },
      { t: "circle", cx: 30, cy: 0, r: 2.5 },
      { t: "circle", cx: 50, cy: 0, r: 2.5 },
      { t: "line", pts: [26, -10, 54, -10] },
      { t: "line", pts: [40, -10, 40, -20] },
      { t: "line", pts: [34, -20, 46, -20] },
    ],
    pins: twoPins(false, { num: a, name: a }, { num: b, name: b }),
    showNames: false,
    showNumbers: false,
    refAt: [40, -28],
    valueAt: [40, 22],
  };
}

/** A drawing along x turned to go down: (x, y) → (−y, x). */
const turned = (g: Gfx): Gfx => {
  const pts = (list: readonly number[]) => list.flatMap((_, i) => (i % 2 ? [] : [-(list[i + 1] ?? 0), list[i] ?? 0]));
  if (g.t === "rect") return { ...g, x: -g.y - g.h, y: g.x, w: g.h, h: g.w };
  if (g.t === "circle") return { ...g, cx: -g.cy, cy: g.cx };
  if (g.t === "text") return { ...g, x: -g.y, y: g.x };
  return { ...g, pts: pts(g.pts) };
};
/** The same drawing from its other end. */
const reversed = (g: Gfx): Gfx => {
  if (g.t === "rect") return { ...g, x: 80 - g.x - g.w };
  if (g.t === "circle") return { ...g, cx: 80 - g.cx };
  if (g.t === "text") return { ...g, x: 80 - g.x };
  return { ...g, pts: g.pts.map((v, i) => (i % 2 ? v : 80 - v)) };
};
/** A coil's bump: half a circle from x to x + 10, up. */
const bump = (x: number): number[] => Array.from({ length: 9 }, (_, i) => [x + 5 - 5 * Math.cos((i * Math.PI) / 8), -6 * Math.sin((i * Math.PI) / 8)]).flat().map((v) => Math.round(v * 100) / 100);

/** The push button going down, from a line to ground. */
export function switchDown(id: string, _vertical: boolean, a: string, b: string): SymbolDef {
  const across = button(id, a, b);
  return { ...across, gfx: across.gfx.map(turned), pins: twoPins(true, { num: a, name: a }, { num: b, name: b }), refAt: [26, 36], valueAt: [26, 50] };
}

/** Línea P, P4: the rest of the two-terminal parts, drawn along x with pin 1 (K, +) at the origin. */
const TWO_PORTS = {
  inductor: [{ t: "line", pts: [20, 0, ...bump(20), ...bump(30), ...bump(40), ...bump(50), 60, 0] }],
  // Its cathode is pin 1, as in KiCad's own: a Schottky, with the bar's two hooks.
  diode: [
    { t: "line", pts: [20, 0, 32, 0] },
    { t: "line", pts: [48, 0, 60, 0] },
    { t: "poly", pts: [48, -9, 48, 9, 32, 0] },
    { t: "line", pts: [36, -6, 36, -9, 32, -9, 32, 9, 28, 9, 28, 6] },
  ],
  /** Two back to back: it clamps both ways (or a unidirectional one, drawn the same). */
  tvs: [
    { t: "line", pts: [20, 0, 28, 0] },
    { t: "line", pts: [52, 0, 60, 0] },
    { t: "poly", pts: [28, -8, 28, 8, 40, 0] },
    { t: "poly", pts: [52, -8, 52, 8, 40, 0] },
    { t: "line", pts: [44, -11, 40, -8, 40, 8, 36, 11] },
  ],
  cell: [
    { t: "line", pts: [20, 0, 36, 0] },
    { t: "line", pts: [36, -14, 36, 14] },
    { t: "line", pts: [44, -7, 44, 7] },
    { t: "line", pts: [44, 0, 60, 0] },
    { t: "line", pts: [26, -12, 32, -12] },
    { t: "line", pts: [29, -15, 29, -9] },
  ],
  fuse: [
    { t: "rect", x: 22, y: -6, w: 36, h: 12 },
    { t: "line", pts: [20, 0, 60, 0] },
  ],
  thermistor: [
    { t: "rect", x: 20, y: -8, w: 40, h: 16 },
    { t: "line", pts: [22, 16, 28, 16, 54, -16] },
  ],
  /** A coil that couples to another: the receiver's in a wireless charger. */
  coil: [
    { t: "line", pts: [20, 0, ...bump(20), ...bump(30), ...bump(40), ...bump(50), 60, 0] },
    { t: "line", pts: [22, -12, 58, -12] },
  ],
} as const satisfies Readonly<Record<string, readonly Gfx[]>>;
export type TwoPortKind = keyof typeof TWO_PORTS;
export const isTwoPort = (kind: string): kind is TwoPortKind => kind in TWO_PORTS;

/** `a` is the pin at the origin: "1", or "2" and the drawing goes the other way round. */
export function twoPort(id: string, kind: TwoPortKind | "led", vertical: boolean, a: string, b: string): SymbolDef {
  const base: readonly Gfx[] = kind === "led" ? led(id, "2", "1", false).gfx : TWO_PORTS[kind];
  const along = a === "1" ? base : base.map(reversed);
  return {
    id,
    gfx: vertical ? along.map(turned) : along,
    pins: twoPins(vertical, { num: a, name: a }, { num: b, name: b }),
    showNames: false,
    showNumbers: false,
    refAt: vertical ? [18, 36] : [40, -18],
    valueAt: vertical ? [18, 50] : [40, 26],
  };
}

/** A MOSFET, its gate on the left. An N one has its drain on top; a P one, its source (the supply's side). */
export function mosfet(id: string, channel: "n" | "p", nums: { readonly g: string; readonly s: string; readonly d: string }): SymbolDef {
  const up = channel === "n" ? { num: nums.d, name: "D" } : { num: nums.s, name: "S" };
  const down = channel === "n" ? { num: nums.s, name: "S" } : { num: nums.d, name: "D" };
  // The arrow on the channel's middle line: in for N, out for P.
  const arrow = channel === "n" ? [28, 40, 35, 36, 35, 44] : [38, 40, 31, 36, 31, 44];
  // The body's own diode, beside: it points to the drain in a P one and in an N one.
  return {
    id,
    gfx: [
      { t: "line", pts: [20, 28, 20, 52] },
      { t: "line", pts: [26, 25, 26, 33] },
      { t: "line", pts: [26, 36, 26, 44] },
      { t: "line", pts: [26, 47, 26, 55] },
      { t: "line", pts: [26, 29, 40, 29, 40, 20] },
      { t: "line", pts: [26, 51, 40, 51, 40, 60] },
      { t: "line", pts: [26, 40, 40, 40, 40, channel === "n" ? 51 : 29] },
      { t: "poly", pts: arrow, fill: true },
      { t: "line", pts: [40, 24, 54, 24, 54, 56, 40, 56] },
      { t: "poly", pts: [49, 44, 59, 44, 54, 36], fill: true },
      { t: "line", pts: [49, 36, 59, 36] },
      { t: "circle", cx: 38, cy: 40, r: 27 },
    ],
    pins: [
      { num: nums.g, name: "G", type: "input", x: 0, y: 40, dir: "R", len: PIN_LEN },
      { ...up, type: "passive", x: 40, y: 0, dir: "D", len: PIN_LEN },
      { ...down, type: "passive", x: 40, y: 80, dir: "U", len: PIN_LEN },
    ],
    showNames: false,
    showNumbers: false,
    refAt: [72, 36],
    valueAt: [72, 50],
  };
}

/** Potentiometer, vertical: ends at the top and bottom, the wiper from the side `wiper` faces. */
export function pot(id: string, top: string, bottom: string, wiper: string, side: "L" | "R"): SymbolDef {
  const d = side === "R" ? 1 : -1;
  return {
    id,
    gfx: [
      { t: "rect", x: -8, y: 20, w: 16, h: 40 },
      { t: "poly", pts: [d * 10, 40, d * 18, 36, d * 18, 44], fill: true },
    ],
    pins: [
      { num: top, name: top, type: "passive", x: 0, y: 0, dir: "D", len: PIN_LEN },
      { num: bottom, name: bottom, type: "passive", x: 0, y: 80, dir: "U", len: PIN_LEN },
      { num: wiper, name: wiper, type: "passive", x: d * 40, y: 40, dir: side === "R" ? "L" : "R", len: 22 },
    ],
    showNames: false,
    showNumbers: false,
    refAt: [-d * 14, 36],
    valueAt: [-d * 14, 50],
  };
}

// ── Supply and ground ────────────────────────────────────────────────────────────────────────────

/** A supply rail (a bar above its point) or the ground (three bars under it). */
export function powerSymbol(net: string, ground: boolean): SymbolDef {
  const gfx: Gfx[] = ground
    ? [
        { t: "line", pts: [0, 0, 0, 8] },
        { t: "line", pts: [-10, 8, 10, 8] },
        { t: "line", pts: [-6, 12, 6, 12] },
        { t: "line", pts: [-2, 16, 2, 16] },
      ]
    : [
        { t: "line", pts: [0, 0, 0, -10] },
        { t: "line", pts: [-10, -10, 10, -10] },
      ];
  return {
    id: net,
    gfx,
    pins: [{ num: "1", name: net, type: "power_in", x: 0, y: 0, dir: ground ? "D" : "U", len: 0, hidden: true }],
    power: true,
    showNames: false,
    showNumbers: false,
    refAt: [0, ground ? 30 : -30],
    // The supply's name over its bar; the ground needs none.
    valueAt: [0, ground ? 30 : -14],
  };
}

/** KiCad's power flag: tells its checks that a net is supplied (the board's regulator, the USB). */
export function powerFlag(): SymbolDef {
  return {
    id: "PWR_FLAG",
    gfx: [{ t: "line", pts: [0, 0, 0, -10, -10, -16, 0, -22, 10, -16, 0, -10] }],
    pins: [{ num: "1", name: "pwr", type: "power_out", x: 0, y: 0, dir: "U", len: 0, hidden: true }],
    power: true,
    showNames: false,
    showNumbers: false,
    refAt: [0, -40],
    valueAt: [0, -28],
  };
}

// ── Boxes: a chip or a board, its pins on the four sides ─────────────────────────────────────────

export interface BoxPin {
  readonly num: string;
  readonly name: string;
  readonly type: PinType;
  /** Shown outside the pin line (a board's header position). */
  readonly label?: string;
}
export interface BoxSides {
  readonly left: readonly (BoxPin | null)[];
  readonly right: readonly (BoxPin | null)[];
  readonly top: readonly BoxPin[];
  readonly bottom: readonly BoxPin[];
}

/**
 * A box with its pins: left and right from the top, 20 u apart (null leaves a gap between groups);
 * top and bottom 40 u apart (60 in a package, more with `apart`, for long supply names), centred. Pin names inside the box; with `numbers` (a package's), each
 * one over its pin line.
 */
export function box(id: string, sides: BoxSides, minW = 80, numbers = false, apart = 0): { def: SymbolDef; w: number; h: number } {
  // The name, then (smaller) its position on the board's header: "GPIO8  J1-12".
  const name = (p: BoxPin | null) => (p ? textWidth(p.name) + (p.label ? textWidth(p.label, 7) + 6 : 0) : 0);
  const sideW = Math.max(0, ...sides.left.map(name)) + Math.max(0, ...sides.right.map(name)) + (numbers && sides.left.length ? 50 : 30);
  // A package's rails say their name over each pin: room for "VBUS" beside "VBUS".
  const step = Math.max(numbers ? 60 : 40, snapUp(apart));
  const topW = Math.max(sides.top.length, sides.bottom.length) * step + 20;
  const w = snapUp(Math.max(minW, sideW, topW) / 2) * 2;
  const rows = Math.max(sides.left.length, sides.right.length, 1);
  // KiCad writes the names of the pins above and below upright: a package's need that much room.
  const upright = (list: readonly BoxPin[]) => (numbers ? snapUp(Math.max(0, ...list.map((p) => textWidth(p.name))) + 26) : 0);
  const topRoom = Math.max(sides.top.length ? 30 : 20, upright(sides.top));
  const bottomRoom = Math.max(sides.bottom.length ? 30 : 20, upright(sides.bottom));
  const h = snapUp(topRoom + (rows - 1) * PITCH + bottomRoom);
  const gfx: Gfx[] = [{ t: "rect", x: 0, y: 0, w, h, fill: true }];
  const pins: SymPin[] = [];
  const row = (i: number) => snap(topRoom) + i * PITCH;
  sides.left.forEach((p, i) => {
    if (!p) return;
    const y = row(i);
    pins.push({ num: p.num, name: p.name, type: p.type, x: -PIN_LEN, y, dir: "R", len: PIN_LEN });
    gfx.push({ t: "text", x: 6, y: y + 3.5, text: p.name, size: TEXT, anchor: "start", pin: true });
    if (numbers) gfx.push({ t: "text", x: -PIN_LEN / 2, y: y - 3, text: p.num, size: 7, anchor: "middle", pin: true });
    if (p.label) gfx.push({ t: "text", x: 12 + textWidth(p.name), y: y + 3, text: p.label, size: 7, anchor: "start", pin: true });
  });
  sides.right.forEach((p, i) => {
    if (!p) return;
    const y = row(i);
    pins.push({ num: p.num, name: p.name, type: p.type, x: w + PIN_LEN, y, dir: "L", len: PIN_LEN });
    gfx.push({ t: "text", x: w - 6, y: y + 3.5, text: p.name, size: TEXT, anchor: "end", pin: true });
    if (numbers) gfx.push({ t: "text", x: w + PIN_LEN / 2, y: y - 3, text: p.num, size: 7, anchor: "middle", pin: true });
    if (p.label) gfx.push({ t: "text", x: w - 12 - textWidth(p.name), y: y + 3, text: p.label, size: 7, anchor: "end", pin: true });
  });
  const across = (list: readonly BoxPin[], y: number, dir: Dir, ty: number) =>
    list.forEach((p, i) => {
      const x = snap(w / 2 - ((list.length - 1) * step) / 2) + i * step;
      pins.push({ num: p.num, name: p.name, type: p.type, x, y, dir, len: PIN_LEN });
      gfx.push({ t: "text", x, y: ty, text: p.name, size: TEXT, anchor: "middle", pin: true });
      if (numbers) gfx.push({ t: "text", x: x + 3, y: y + (dir === "D" ? 14 : -8), text: p.num, size: 7, anchor: "start", pin: true });
    });
  across(sides.top, -PIN_LEN, "D", 16);
  across(sides.bottom, h + PIN_LEN, "U", h - 7);
  return { def: { id, gfx, pins, showNames: true, showNumbers: numbers, refAt: [0, -16], valueAt: [0, -4] }, w, h };
}

/** A 2×N header (the Pi's 40 pins): odd pins on the left, even on the right, each with its name. */
export function header(id: string, odd: readonly BoxPin[], even: readonly BoxPin[]): { def: SymbolDef; w: number; h: number } {
  const longest = Math.max(...odd.map((p) => textWidth(p.name)), ...even.map((p) => textWidth(p.name)));
  const w = snapUp((longest * 2 + 40) / 2) * 2;
  const rows = Math.max(odd.length, even.length);
  const h = (rows + 1) * PITCH;
  const gfx: Gfx[] = [{ t: "rect", x: 0, y: 0, w, h, fill: true }];
  const pins: (SymPin & { label?: string })[] = [];
  odd.forEach((p, i) => {
    const y = (i + 1) * PITCH;
    pins.push({ num: p.num, name: p.name, type: p.type, label: p.label, x: -PIN_LEN, y, dir: "R", len: PIN_LEN });
    gfx.push(
      { t: "text", x: 6, y: y + 3.5, text: p.name, size: TEXT, anchor: "start", pin: true },
      { t: "text", x: -PIN_LEN / 2, y: y - 3, text: p.label ?? p.num, size: 7, anchor: "middle", pin: true },
    );
  });
  even.forEach((p, i) => {
    const y = (i + 1) * PITCH;
    pins.push({ num: p.num, name: p.name, type: p.type, label: p.label, x: w + PIN_LEN, y, dir: "L", len: PIN_LEN });
    gfx.push(
      { t: "text", x: w - 6, y: y + 3.5, text: p.name, size: TEXT, anchor: "end", pin: true },
      { t: "text", x: w + PIN_LEN / 2, y: y - 3, text: p.label ?? p.num, size: 7, anchor: "middle", pin: true },
    );
  });
  // The pin numbers are the netlist's (GPIO2, 3V3); the header's positions are drawn on the page.
  return { def: { id, gfx, pins: pins.map(({ label: _, ...p }) => p), showNames: true, showNumbers: false, refAt: [0, -16], valueAt: [0, -4] }, w, h };
}
