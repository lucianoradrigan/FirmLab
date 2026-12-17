import { describe, expect, it } from "vitest";
import { FpsWatch } from "./fps-watch";

/** Feeds frames every `ms` from `from` to `to`; the times at which the watch fired. */
function run(w: FpsWatch, from: number, to: number, ms: number): number[] {
  const fired: number[] = [];
  for (let t = from; t <= to; t += ms) if (w.frame(t)) fired.push(t);
  return fired;
}

describe("FpsWatch", () => {
  it("fires once after 3 s under 24 fps", () => {
    const w = new FpsWatch();
    const fired = run(w, 0, 10000, 1000 / 15);
    expect(fired).toHaveLength(1);
    expect(fired[0]).toBeGreaterThanOrEqual(3000);
    expect(fired[0]).toBeLessThan(3700);
  });

  it("never fires at 30 or 60 fps", () => {
    expect(run(new FpsWatch(), 0, 20000, 1000 / 30)).toEqual([]);
    expect(run(new FpsWatch(), 0, 20000, 1000 / 60)).toEqual([]);
  });

  it("needs the slowness sustained: a short stall does not count", () => {
    const w = new FpsWatch();
    expect(run(w, 0, 2000, 1000 / 60)).toEqual([]);
    expect(run(w, 2010, 4000, 1000 / 10)).toEqual([]);
    expect(run(w, 4010, 20000, 1000 / 60)).toEqual([]);
  });

  it("does not count a paused loop (hidden tab) as slow", () => {
    const w = new FpsWatch();
    expect(run(w, 0, 1000, 1000 / 60)).toEqual([]);
    expect(w.frame(60000)).toBe(false);
    expect(run(w, 60016, 70000, 1000 / 60)).toEqual([]);
  });
});
