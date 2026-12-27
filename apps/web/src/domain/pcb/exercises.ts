// Línea P, P8.5: five small layout exercises checked in the page, without a server. Each one is a
// simplified model with one or two rules, in millimetres; it does not replace KiCad's DRC, and the page
// says so. The goals marked "of this exercise" are ours; the others are the course's rules.
import { traceBudget } from "./calc";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** What the reader moves: a piece in the drawing, or a value (the track's width, kept in x). */
export interface Piece {
  readonly id: string;
  readonly axis: "x" | "y" | "xy" | "value";
  readonly start: Point;
  readonly min: Point;
  readonly max: Point;
  readonly step: number;
}

export type Placement = Readonly<Record<string, Point>>;

export interface Reading {
  readonly id: string;
  readonly value: number;
  readonly unit: "mm" | "mm²" | "mV";
  readonly digits: number;
}

export interface Check {
  /** "ok", or the first rule that is not met yet: the key of its sentence. */
  readonly state: string;
  readonly readings: readonly Reading[];
}

export interface Exercise {
  readonly id: string;
  /** The tutorial that teaches it (folder under kicad/tutorials). */
  readonly tutorial: string;
  readonly board: { readonly w: number; readonly h: number };
  readonly pieces: readonly Piece[];
  /** Every state `check` can return besides "ok". */
  readonly states: readonly string[];
  readonly check: (at: Placement) => Check;
}

export const HINTS = 2;

const at = (p: Placement, id: string): Point => p[id] ?? { x: Number.NaN, y: Number.NaN };
const mm = (id: string, value: number, digits = 1): Reading => ({ id, value, unit: "mm", digits });
/** Hundredths of a step of dust from adding 0.01 many times. */
const EPS = 1e-6;

/** Area of a polygon (shoelace). */
export function polygonArea(points: readonly Point[]): number {
  let twice = 0;
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length] ?? p;
    twice += p.x * q.y - q.x * p.y;
  });
  return Math.abs(twice) / 2;
}

export interface Box {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}
export const boxAt = (c: Point, w: number, h: number): Box => ({ x0: c.x - w / 2, y0: c.y - h / 2, x1: c.x + w / 2, y1: c.y + h / 2 });
export const overlap = (a: Box, b: Box) => a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS;

/** Whether the segment a–b touches the box (Liang–Barsky). */
export function crosses(a: Point, b: Point, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const d = { x: b.x - a.x, y: b.y - a.y };
  for (const [p, q] of [
    [-d.x, a.x - box.x0],
    [d.x, box.x1 - a.x],
    [-d.y, a.y - box.y0],
    [d.y, box.y1 - a.y],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
  }
  return t0 < t1 - EPS;
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** 1. The decoupling loop: supply pin → capacitor → GND pin. */
export const LOOP = {
  vdd: { x: 7.6, y: 5.4 },
  gnd: { x: 7.6, y: 6.67 },
  chip: { x0: 1, y0: 3.5, x1: 8.3, y1: 9.8 },
  /** Half the distance between the capacitor's pads, and its courtyard. */
  half: 0.8,
  courtyard: { w: 1.4, h: 3 },
  goal: { area: 3, length: 5 },
} as const;
export const capPads = (c: Point) => [{ x: c.x, y: c.y - LOOP.half }, { x: c.x, y: c.y + LOOP.half }] as const;

/** 2. Two tracks and a pad: 0.2 mm on both sides of the one that moves. */
export const GAP = { width: 0.25, fixed: 1.8, padTop: 2.925, rule: 0.2 } as const;

/** 3. The keepout of KiCad's ESP32-S3-WROOM-1 footprint: 48 mm wide, and the antenna's 6 mm on the board. */
export const ANTENNA = {
  keepout: { x0: 4, y0: 0, x1: 52, y1: 6 },
  module: { x0: 19, y0: 0, x1: 37, y1: 25.5 },
  cap: { w: 4, h: 2.4 },
  conn: { w: 6, h: 4.5 },
} as const;

/** 4. The width: enough copper for the drop, and room between two pads. */
export const WIDTH = { current: 1.5, length: 40, copper: 35, drop: 50, temp: 70, between: 1.6, rule: 0.2 } as const;

/** 5. A signal over a plane with a cut. */
export const CUT = { from: { x: 5, y: 8 }, to: { x: 35, y: 8 }, slot: { x0: 18.5, y0: 0, x1: 21.5, y1: 14 }, margin: 1 } as const;

export const EXERCISES: readonly Exercise[] = [
  {
    id: "loop",
    tutorial: "buck-layout",
    board: { w: 22, h: 14 },
    pieces: [{ id: "cap", axis: "xy", start: { x: 17, y: 3 }, min: { x: 8.5, y: 2 }, max: { x: 20.5, y: 12 }, step: 0.5 }],
    states: ["overlap", "area", "length"],
    check: (p) => {
      const c = at(p, "cap");
      const [a, b] = capPads(c);
      const area = polygonArea([LOOP.vdd, a, b, LOOP.gnd]);
      const length = distance(LOOP.vdd, a) + distance(b, LOOP.gnd);
      const state = overlap(boxAt(c, LOOP.courtyard.w, LOOP.courtyard.h), LOOP.chip)
        ? "overlap"
        : area > LOOP.goal.area
          ? "area"
          : length > LOOP.goal.length
            ? "length"
            : "ok";
      return { state, readings: [{ id: "area", value: area, unit: "mm²", digits: 1 }, mm("length", length)] };
    },
  },
  {
    id: "clearance",
    tutorial: "drc-walkthrough",
    board: { w: 7, h: 4.4 },
    pieces: [{ id: "track", axis: "y", start: { x: 0, y: 2.17 }, min: { x: 0, y: 1.9 }, max: { x: 0, y: 2.9 }, step: 0.01 }],
    states: ["short", "track", "pad"],
    check: (p) => {
      const { y } = at(p, "track");
      const toTrack = y - GAP.fixed - GAP.width;
      const toPad = GAP.padTop - y - GAP.width / 2;
      const state = Math.min(toTrack, toPad) <= EPS ? "short" : toTrack < GAP.rule - EPS ? "track" : toPad < GAP.rule - EPS ? "pad" : "ok";
      return { state, readings: [mm("toTrack", Math.max(toTrack, 0), 2), mm("toPad", Math.max(toPad, 0), 2)] };
    },
  },
  {
    id: "antenna",
    tutorial: "integrated-node",
    board: { w: 56, h: 32 },
    pieces: [
      { id: "cap", axis: "xy", start: { x: 12, y: 3 }, min: { x: 2, y: 2 }, max: { x: 54, y: 30 }, step: 1 },
      { id: "conn", axis: "xy", start: { x: 45, y: 4 }, min: { x: 3, y: 3 }, max: { x: 53, y: 29 }, step: 1 },
      { id: "zone", axis: "y", start: { x: 0, y: 1 }, min: { x: 0, y: 0 }, max: { x: 0, y: 14 }, step: 1 },
    ],
    states: ["parts", "module", "zone", "together"],
    check: (p) => {
      const cap = boxAt(at(p, "cap"), ANTENNA.cap.w, ANTENNA.cap.h);
      const conn = boxAt(at(p, "conn"), ANTENNA.conn.w, ANTENNA.conn.h);
      const inside = [cap, conn].filter((b) => overlap(b, ANTENNA.keepout)).length;
      const zone = Math.max(ANTENNA.keepout.y1 - at(p, "zone").y, 0);
      const state = inside
        ? "parts"
        : overlap(cap, ANTENNA.module) || overlap(conn, ANTENNA.module)
          ? "module"
          : overlap(cap, conn)
            ? "together"
            : zone > 0
              ? "zone"
              : "ok";
      return { state, readings: [mm("zone", zone, 0)] };
    },
  },
  {
    id: "width",
    tutorial: "battery-charger",
    board: { w: 40, h: 12 },
    pieces: [{ id: "width", axis: "value", start: { x: 0.2, y: 0 }, min: { x: 0.15, y: 0 }, max: { x: 1.5, y: 0 }, step: 0.05 }],
    states: ["drop", "room"],
    check: (p) => {
      const { x: w } = at(p, "width");
      const drop = traceBudget(WIDTH.current, WIDTH.length, w, WIDTH.copper, WIDTH.temp).drop * 1e3;
      const room = (WIDTH.between - w) / 2;
      const state = drop > WIDTH.drop ? "drop" : room < WIDTH.rule - EPS ? "room" : "ok";
      return { state, readings: [{ id: "drop", value: drop, unit: "mV", digits: 0 }, mm("room", room, 2)] };
    },
  },
  {
    id: "cut",
    tutorial: "gnd-return",
    board: { w: 40, h: 24 },
    pieces: [{ id: "corner", axis: "xy", start: { x: 20, y: 8 }, min: { x: 7, y: 2 }, max: { x: 33, y: 22 }, step: 1 }],
    states: ["cross", "near"],
    check: (p) => {
      const c = at(p, "corner");
      const hits = (box: Box) => crosses(CUT.from, c, box) || crosses(c, CUT.to, box);
      const { slot, margin } = CUT;
      const crossing = hits(slot);
      const state = crossing ? "cross" : hits({ x0: slot.x0 - margin, y0: slot.y0, x1: slot.x1 + margin, y1: slot.y1 + margin }) ? "near" : "ok";
      return { state, readings: [mm("detour", crossing ? returnDetour(c) : 0, 0)] };
    },
  },
];

/** Height of the signal at the middle of the cut. */
export function heightAtCut(c: Point): number {
  const x = (CUT.slot.x0 + CUT.slot.x1) / 2;
  const [a, b] = c.x >= x ? [CUT.from, c] : [c, CUT.to];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
}
/** Extra path of the return current: down to the end of the cut and back up. */
export const returnDetour = (c: Point) => 2 * Math.max(CUT.slot.y1 - heightAtCut(c), 0);

export const startOf = (e: Exercise): Placement => Object.fromEntries(e.pieces.map((p) => [p.id, p.start]));

/** A piece at `to`, on its axis, inside its limits and on its step. */
export function place(piece: Piece, now: Point, to: Point): Point {
  const one = (axis: "x" | "y") => {
    if (axis === "x" ? piece.axis === "y" : piece.axis === "x" || piece.axis === "value") return now[axis];
    const from = piece.start[axis];
    const snapped = from + Math.round((to[axis] - from) / piece.step) * piece.step;
    return Number(Math.min(Math.max(snapped, piece.min[axis]), piece.max[axis]).toFixed(4));
  };
  return { x: one("x"), y: one("y") };
}

/** One step with the arrows (`steps` at a time). */
export const nudge = (piece: Piece, now: Point, dx: number, dy: number, steps = 1): Point =>
  place(piece, now, { x: now.x + dx * piece.step * steps, y: now.y + dy * piece.step * steps });
