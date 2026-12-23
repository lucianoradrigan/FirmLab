import { describe, expect, it } from "vitest";
import { Pacer } from "./pace.ts";
import { Playback, STILL_FRAME_MS } from "./playback.ts";
import { PinTimeline, TIMELINE_CAPACITY, Track } from "./timeline.ts";
import type { PinState } from "./types.ts";

const hi: PinState = { kind: "digital", level: 1 };
const lo: PinState = { kind: "digital", level: 0 };

describe("the pin timeline", () => {
  it("keeps the last changes of 100 000 in bounded memory and counts exactly what it dropped", () => {
    const t = new PinTimeline();
    for (let i = 0; i < 100_000; i++) t.push({ pin: i % 2 ? "PB5" : "PD3", state: i % 4 < 2 ? hi : lo, at: i / 10 });
    expect(t.size).toBe(2 * TIMELINE_CAPACITY);
    expect(t.dropped).toBe(100_000 - 2 * TIMELINE_CAPACITY);
    // What can be shown whole starts at the oldest change still kept of the pin that lost most.
    expect(t.range().to).toBeCloseTo(9999.9, 6);
    expect(t.range().from).toBeCloseTo((100_000 - 2 * TIMELINE_CAPACITY + 1) / 10, 6);
  });

  it("finds a state in O(log n): 17 looks for 100 000 changes", () => {
    const track = new Track<number>(100_000);
    for (let i = 0; i < 100_000; i++) track.push(i, i);
    let looks = 0;
    const timeOf = track.timeOf.bind(track);
    track.timeOf = (i) => {
      looks++;
      return timeOf(i);
    };
    expect(track.valueAt(67_890.5)).toBe(67_890);
    expect(looks).toBeLessThanOrEqual(17);
    expect(track.valueAt(-1)).toBeUndefined();
  });

  it("answers the state at an instant, and nothing before the first change", () => {
    const t = new PinTimeline();
    t.push({ pin: "PB5", state: hi, at: 10 });
    t.push({ pin: "PB5", state: lo, at: 26.384 });
    expect(t.stateAt("PB5", 9.9)).toBeUndefined();
    expect(t.stateAt("PB5", 10)).toEqual(hi);
    expect(t.stateAt("PB5", 26.383)).toEqual(hi);
    expect(t.stateAt("PB5", 26.384)).toEqual(lo);
    expect(t.stateAt("PD7", 20)).toBeUndefined();
    expect([...t.statesAt(20).keys()]).toEqual(["PB5"]);
  });

  it("integrates levels and duties: a 16 ms pulse is there in the frames that cross it", () => {
    const t = new PinTimeline();
    t.push({ pin: "PB5", state: lo, at: 0 });
    t.push({ pin: "PB5", state: hi, at: 40 });
    t.push({ pin: "PB5", state: lo, at: 56 });
    t.push({ pin: "PB5", state: { kind: "pwm", hz: 490, duty: 0.25 }, at: 100 });
    expect(t.meanDuty("PB5", 0, 40)).toBe(0);
    expect(t.meanDuty("PB5", 32, 64)).toBeCloseTo(0.5, 12);
    expect(t.meanDuty("PB5", 45, 50)).toBe(1);
    expect(t.meanDuty("PB5", 90, 110)).toBeCloseTo(0.125, 12);
    expect(t.meanDuty("PB5", 110, 110)).toBe(0.25);
    // Whatever the frames, their light adds up to the pulse.
    for (const dt of [5, 16.7, 33.3]) {
      let sum = 0;
      for (let a = 0; a < 80; a += dt) sum += t.meanDuty("PB5", a, a + dt) * dt;
      expect(sum, String(dt)).toBeCloseTo(16, 6);
    }
  });

  it("reaches back a minute, or less when a pin changed too much", () => {
    const t = new PinTimeline({ capacityPerPin: 4 });
    t.push({ pin: "A", state: hi, at: 5 });
    t.extend(90_000);
    expect(t.range()).toEqual({ from: 30_000, to: 90_000 });
    for (let i = 0; i < 6; i++) t.push({ pin: "B", state: i % 2 ? hi : lo, at: 89_000 + i });
    expect(t.range().from).toBe(89_002);
    expect(t.dropped).toBe(2);
  });

  it("draws 8 pins switching at 1 kHz in under 2 ms a frame", () => {
    const t = new PinTimeline();
    const pins = Array.from({ length: 8 }, (_, i) => `P${i}`);
    for (let ms = 0; ms < 2000; ms++) for (const pin of pins) t.push({ pin, state: ms % 2 ? hi : lo, at: ms / 2 });
    const frames = 500;
    const from = performance.now();
    let sum = 0;
    for (let f = 0; f < frames; f++) for (const pin of pins) sum += t.meanDuty(pin, f, f + 16.7);
    const each = (performance.now() - from) / frames;
    expect(sum).toBeGreaterThan(0);
    expect(each).toBeLessThan(2);
  });
});

/** A wall clock and its timers, moved by hand. */
function handClock() {
  let now = 0;
  let timers: { at: number; done: () => void }[] = [];
  const settle = async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  };
  return {
    now: () => now,
    timer: (ms: number) => new Promise<void>((done) => timers.push({ at: now + ms, done })),
    async advance(ms: number) {
      const end = now + ms;
      await settle();
      for (;;) {
        const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!next) break;
        timers = timers.filter((t) => t !== next);
        now = Math.max(now, next.at);
        next.done();
        await settle();
      }
      now = end;
    },
  };
}

describe("waits that follow the pace", () => {
  it("lasts ms / rate, a change of rate half way included", async () => {
    const clock = handClock();
    const pacer = new Pacer(clock);
    let ended = -1;
    const wait = (ms: number) => {
      ended = -1;
      void pacer.wait(ms).then(() => (ended = clock.now()));
    };
    wait(100);
    await clock.advance(200);
    expect(ended).toBe(100);
    pacer.set(0.1);
    wait(100);
    await clock.advance(1100);
    expect(ended).toBe(1200);
    pacer.set(1);
    wait(100); // from 1300
    await clock.advance(50);
    pacer.set(0); // 50 ms left, paused for 5 s
    await clock.advance(5000);
    expect(ended).toBe(-1);
    pacer.set(2);
    await clock.advance(100);
    expect(ended).toBe(1300 + 50 + 5000 + 25);
  });

  it("ends at once when the run stops, paused or not", async () => {
    const clock = handClock();
    const pacer = new Pacer(clock);
    pacer.set(0);
    let ended = false;
    void pacer.wait(1000).then(() => (ended = true));
    await clock.advance(10);
    expect(ended).toBe(false);
    pacer.release();
    await clock.advance(1);
    expect(ended).toBe(true);
  });
});

describe("where the view is in a run", () => {
  it("shows every instant once, a pulse shorter than a frame included, though the pins come in batches", () => {
    const p = new Playback();
    p.restart(0);
    const next = p.frames();
    let light = 0;
    let last = 0;
    for (let wall = 0; wall <= 1000; wall += 16) {
      // avr8js: a pulse of 10 ms at 412 ms, told at the end of its window.
      if (wall === 464) for (const [state, at] of [[hi, 412], [lo, 422]] as const) p.pin({ pin: "PB5", state, at }, wall);
      const f = next(wall);
      if (f.to > last) light += p.pins.meanDuty("PB5", f.from, f.to) * (f.to - f.from);
      last = f.to;
    }
    expect(light).toBeCloseTo(10, 6);
    expect(last).toBeGreaterThan(900);
  });

  it("stops on a past instant and comes back live, the program going on meanwhile", () => {
    const p = new Playback();
    p.restart(0);
    p.pin({ pin: "PB5", state: hi, at: 0 }, 0);
    p.pin({ pin: "PB5", state: lo, at: 5000 }, 5010);
    p.seek(3000, 10_000);
    const next = p.frames();
    expect(p.live).toBe(false);
    expect(next(10_000)).toEqual({ from: 3000 - STILL_FRAME_MS, to: 3000 });
    expect(next(12_000).to).toBe(3000);
    expect(p.pins.stateAt("PB5", 3000)).toEqual(hi);
    expect(p.range(12_000).to).toBeGreaterThan(11_800);
    p.seek(-50, 12_000);
    expect(p.position(12_000)).toBe(0);
    p.goLive();
    expect(p.live).toBe(true);
    expect(p.position(12_000)).toBeGreaterThan(11_800);
  });

  it("stands still while paused and goes on from there, without a jump", () => {
    const p = new Playback();
    p.restart(0);
    p.setRate(0, 1000);
    const at = p.now(1000);
    expect(p.now(6000)).toBe(at);
    p.setRate(0.1, 6000);
    expect(p.now(7000)).toBeCloseTo(at + 100, 6);
    // The ratio measured across the change says nothing about the new pace.
    p.speed(0.5, 6500);
    expect(p.now(7000)).toBeCloseTo(at + 100, 6);
  });

  it("a run that ended shows its last instant, and can still be gone over", () => {
    const p = new Playback();
    p.restart(0);
    p.pin({ pin: "PB5", state: hi, at: 990 }, 1000);
    p.halt(1000);
    expect(p.position(9000)).toBe(1000);
    p.seek(500, 9000);
    expect(p.position(9000)).toBe(500);
    p.restart(9000);
    expect(p.live).toBe(true);
    expect(p.position(9000)).toBe(0);
  });

  it("goes back a minute at most, and shows a device as it was", () => {
    const p = new Playback();
    p.restart(0);
    p.device("strip", { frames: 1 }, 1000);
    p.device("strip", { frames: 2 }, 2000);
    expect(p.deviceAt("strip", 1500)).toEqual({ frames: 1 });
    expect(p.deviceAt("strip", 2500)).toEqual({ frames: 2 });
    p.pin({ pin: "PB5", state: hi, at: 100_000 }, 100_000);
    const { from, to } = p.range(100_000);
    expect(to - from).toBeGreaterThan(59_800);
    expect(to - from).toBeLessThanOrEqual(60_000);
  });
});
