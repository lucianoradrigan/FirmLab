import { type PinState, Playback } from "@firmlab/sim-core";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_VIEW, useLiveView, viewAt } from "./use-live-view";

const hi: PinState = { kind: "digital", level: 1 };
const lo: PinState = { kind: "digital", level: 0 };

// Línea T, T1.5.
describe("a run as its views read it", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] }));
  afterEach(() => vi.useRealTimers());

  it("shows a 16 ms pulse as on, once, though both its edges come together", () => {
    const p = new Playback();
    p.restart(0);
    p.pin({ pin: "PB5", state: lo, at: 0 }, 0);
    p.pin({ pin: "PB5", state: hi, at: 225 }, 260);
    p.pin({ pin: "PB5", state: lo, at: 241 }, 260);
    let view = EMPTY_VIEW;
    const seen: (number | undefined)[] = [];
    const next = p.frames();
    for (let wall = 0; wall <= 600; wall += 100) {
      view = viewAt(p, next(wall), view, []);
      seen.push(view.light.get("PB5"));
    }
    expect(seen.filter((x) => x === 1)).toHaveLength(1);
  });

  it("does not render once per pin event: 2000 of them, a handful of renders", () => {
    const p = new Playback();
    let renders = 0;
    const { result } = renderHook(() => {
      renders++;
      return useLiveView(p);
    });
    act(() => p.restart(performance.now()));
    const before = renders;
    act(() => {
      for (let ms = 0; ms < 1000; ms++) {
        vi.advanceTimersByTime(1);
        const wall = performance.now();
        for (const pin of ["PB5", "PD3"]) p.pin({ pin, state: ms % 2 ? hi : lo, at: ms }, wall);
      }
    });
    expect(renders - before).toBeLessThanOrEqual(10);
    expect(result.current.pins.size).toBe(2);
    // Nothing moves: nothing renders.
    act(() => p.halt(performance.now()));
    act(() => vi.advanceTimersByTime(300));
    const still = renders;
    act(() => vi.advanceTimersByTime(3000));
    // (React may run the component once more to find out that nothing changed.)
    expect(renders - still).toBeLessThanOrEqual(1);
  });

  it("the servo holds its last angle, and going back shows where it was", () => {
    const p = new Playback();
    p.restart(0);
    const pwm = (ms: number): PinState => ({ kind: "pwm", hz: 50, duty: ms / 20 });
    p.pin({ pin: "PB1", state: pwm(1), at: 100 }, 150);
    p.pin({ pin: "PB1", state: pwm(2), at: 1100 }, 1150);
    const now = viewAt(p, p.frames()(3000), EMPTY_VIEW, ["PB1"]);
    p.seek(500, 3000);
    const past = viewAt(p, p.frames()(3000), now, ["PB1"]);
    expect(past.live).toBe(false);
    expect(past.angles.get("PB1") ?? 0).toBeLessThan((now.angles.get("PB1") ?? 0) - 20);
  });
});
