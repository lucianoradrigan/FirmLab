import { describe, expect, it } from "vitest";
import { followStep, responseOf } from "./step-response";
import type { TimeRow } from "./TimeChart";

/** A motor that goes from `from` to `target` with a 12 % overshoot, then stays there with some noise. */
const run = (from: number, target: number, t0: number, seconds: number): TimeRow[] =>
  Array.from({ length: seconds * 10 }, (_, i) => {
    const s = i / 10;
    const v = i === 0 ? from : s < 1 ? target + 0.12 * (target - from) : target + (i % 2 ? 0.5 : -0.5);
    return { t: t0 + s, v: [target, v, 50] };
  });
const follow = (rows: readonly TimeRow[]) => rows.reduce<readonly TimeRow[]>(followStep, []);
const last10 = (rows: readonly TimeRow[]) => rows.filter((r) => r.t > rows[rows.length - 1]!.t - 10);

describe("the response to a new target", () => {
  it("keeps its overshoot when the step has left the 10 s chart", () => {
    const rows = run(0, 100, 0, 40);
    const m = responseOf(follow(rows), last10(rows))!;
    expect(m.overshootPct).toBeCloseTo(12, 6);
    expect(m.settleS).toBeCloseTo(1, 6);
    expect(m.finalError).toBeCloseTo(0, 6);
  });
  it("starts again with a new target, and when time goes back", () => {
    const rows = [...run(0, 100, 0, 20), ...run(100, 150, 20, 5)];
    expect(follow(rows)[0]!.t).toBe(20);
    expect(responseOf(follow(rows), last10(rows))!.overshootPct).toBeCloseTo(12, 6);
    expect(follow([...rows, { t: 0, v: [150, 0, 0] }])).toHaveLength(1);
  });
  it("stops growing after a minute, and the error stays current", () => {
    const rows = [...run(0, 100, 0, 70), ...Array.from({ length: 100 }, (_, i) => ({ t: 70 + i / 10, v: [100, 90, 100] }))];
    const step = follow(rows);
    expect(step[step.length - 1]!.t).toBeLessThanOrEqual(60);
    expect(responseOf(step, last10(rows))!.finalError).toBeCloseTo(10, 6);
  });
  it("says nothing before there are samples", () => expect(responseOf([], [])).toBeNull());
});
