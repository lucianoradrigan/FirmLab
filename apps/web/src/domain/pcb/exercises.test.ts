import { describe, expect, it } from "vitest";
import { traceWidthMm } from "./calc";
import { crosses, type Exercise, EXERCISES, nudge, type Placement, place, polygonArea, startOf, WIDTH } from "./exercises";

const get = (id: string): Exercise => {
  const e = EXERCISES.find((x) => x.id === id);
  if (!e) throw new Error(id);
  return e;
};
const state = (id: string, at: Placement) => get(id).check({ ...startOf(get(id)), ...at }).state;
const p = (x: number, y = 0) => ({ x, y });

/** One way to solve each, and one placement for every other answer. */
const SOLVED: Record<string, Placement> = {
  loop: { cap: p(9.5, 6) },
  clearance: { track: p(0, 2.3) },
  antenna: { cap: p(12, 9), conn: p(45, 12), zone: p(0, 6) },
  width: { width: p(0.8) },
  cut: { corner: p(20, 17) },
};
const WRONG: Record<string, Record<string, Placement>> = {
  loop: { overlap: { cap: p(8.5, 6) }, area: { cap: p(12, 6) }, length: { cap: p(9.5, 2) } },
  clearance: { short: { track: p(0, 1.9) }, track: { track: p(0, 2.2) }, pad: { track: p(0, 2.7) } },
  antenna: {
    parts: { cap: p(12, 9) },
    module: { cap: p(28, 12), conn: p(45, 12), zone: p(0, 6) },
    together: { cap: p(45, 12), conn: p(45, 12), zone: p(0, 6) },
    zone: { cap: p(12, 9), conn: p(45, 12), zone: p(0, 5) },
  },
  width: { drop: { width: p(0.7) }, room: { width: p(1.25) } },
  cut: { cross: { corner: p(20, 13) }, near: { corner: p(20, 15) } },
};

describe("the small PCB exercises", () => {
  it.each(EXERCISES.map((e) => [e.id, e] as const))("%s starts unsolved and can be solved with the arrows alone", (id, e) => {
    expect(e.check(startOf(e)).state).not.toBe("ok");
    expect(state(id, SOLVED[id] ?? {})).toBe("ok");
    // Every solution sits on the pieces' own grid: walk there one step at a time.
    for (const piece of e.pieces) {
      const goal = SOLVED[id]?.[piece.id];
      if (!goal) continue;
      let now = piece.start;
      for (let i = 0; i < 400; i++) now = nudge(piece, now, Math.sign(Math.round((goal.x - now.x) * 1e4)), Math.sign(Math.round((goal.y - now.y) * 1e4)));
      expect(now).toEqual(goal);
    }
  });

  it.each(EXERCISES.map((e) => [e.id, e] as const))("%s: every answer it can give can be reached", (id, e) => {
    expect(Object.keys(WRONG[id] ?? {}).sort()).toEqual([...e.states].sort());
    for (const [want, at] of Object.entries(WRONG[id] ?? {})) expect(state(id, at), want).toBe(want);
  });

  it("the width agrees with the calculator", () => {
    const need = traceWidthMm(WIDTH.current, WIDTH.length, WIDTH.copper, WIDTH.drop, WIDTH.temp);
    expect(need).toBeCloseTo(0.705, 3);
    expect(state("width", { width: p(need + 0.001) })).toBe("ok");
    expect(state("width", { width: p(need - 0.001) })).toBe("drop");
  });

  it("0.2 mm is accepted and 0.19 is not, without dust from the steps", () => {
    const { pieces } = get("clearance");
    const track = pieces[0];
    if (!track) throw new Error("track");
    let y = track.start;
    for (let i = 0; i < 7; i++) y = nudge(track, y, 0, 1);
    expect(state("clearance", { track: y })).toBe("track");
    expect(state("clearance", { track: nudge(track, y, 0, 1) })).toBe("ok");
  });

  it("keeps each piece on its axis and inside the board", () => {
    const zone = get("antenna").pieces[2];
    if (!zone) throw new Error("zone");
    expect(place(zone, zone.start, p(30, 99))).toEqual(p(0, 14));
  });

  it("measures areas and crossings", () => {
    expect(polygonArea([p(0, 0), p(2, 0), p(2, 3), p(0, 3)])).toBe(6);
    const box = { x0: 1, y0: 1, x1: 2, y1: 2 };
    expect(crosses(p(0, 0), p(3, 3), box)).toBe(true);
    expect(crosses(p(0, 0), p(3, 0), box)).toBe(false);
    expect(crosses(p(0, 3), p(0.5, 0), box)).toBe(false);
  });
});
