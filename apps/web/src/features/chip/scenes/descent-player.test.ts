import { describe, expect, it } from "vitest";
import { MOVE_MS, nextLayer, retarget, tweenAt } from "./descent-player";

describe("the descent player (Etapa 15.6)", () => {
  it("eases from one layer to the next over MOVE_MS, then holds", () => {
    const t = { from: 0, to: 1, start: 1000 };
    expect(tweenAt(t, 1000)).toBe(0);
    expect(tweenAt(t, 1000 + MOVE_MS / 2)).toBeCloseTo(0.5);
    expect(tweenAt(t, 1000 + MOVE_MS / 4)).toBeLessThan(0.25);
    expect(tweenAt(t, 1000 + MOVE_MS)).toBe(1);
    expect(tweenAt(t, 1000 + 10 * MOVE_MS)).toBe(1);
  });

  it("a longer jump takes longer, at most twice a move", () => {
    const far = { from: 0, to: 4, start: 0 };
    expect(tweenAt(far, MOVE_MS)).toBeLessThan(4);
    expect(tweenAt(far, 2 * MOVE_MS)).toBe(4);
  });

  it("a new step mid-move starts from where the scene is, not from the old layer", () => {
    const t = { from: 0, to: 1, start: 0 };
    const back = retarget(t, 0, MOVE_MS / 2);
    expect(back.from).toBeCloseTo(0.5);
    expect(back.to).toBe(0);
  });

  it("the autoplay walks the layers and stops at the last", () => {
    expect(nextLayer(0, 4)).toBe(1);
    expect(nextLayer(2, 4)).toBe(3);
    expect(nextLayer(3, 4)).toBeNull();
  });
});
