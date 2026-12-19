import { describe, expect, it } from "vitest";
import { FRAME_WATCH_START, type FrameWatch, watchFrame } from "./frame-watch";

const run = (waits: readonly number[]) => {
  let w: FrameWatch = FRAME_WATCH_START;
  let tooSlow = false;
  for (const ms of waits) {
    const r = watchFrame(w, ms);
    w = r.next;
    tooSlow ||= r.tooSlow;
  }
  return tooSlow;
};

describe("the 3D bench's slowness watch (Etapa 28.1)", () => {
  it("a few frames a second that each draw at once are not slow (a pointer moved slowly)", () => {
    // 6 s of hover: a frame every 250 ms, each drawn in one refresh
    expect(run(Array.from({ length: 24 }, () => 16))).toBe(false);
  });

  it("frames that each wait for the one before, for a second and a half, are", () => {
    expect(run(Array.from({ length: 8 }, () => 200))).toBe(true);
    expect(run(Array.from({ length: 7 }, () => 200))).toBe(false);
  });

  it("a machine drawing about one frame a second goes 2D within a few frames", () => {
    expect(run([16, 700, 700, 700])).toBe(true);
  });

  it("one long wait (a tab coming back, a hiccup) is not", () => {
    expect(run([16, 2000, 16, 16, 300, 16])).toBe(false);
  });

  it("slow frames must come in a row", () => {
    const waits = Array.from({ length: 30 }, (_, i) => (i % 3 === 0 ? 16 : 200));
    expect(run(waits)).toBe(false);
  });
});
