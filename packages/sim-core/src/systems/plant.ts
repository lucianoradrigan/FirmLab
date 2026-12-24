// Línea T, T2c and T2d: what every system's plant shares. A plant is a pure function of its state,
// its inputs and a step, with a fixed inner step, so nothing depends on the frame rate. Inside the
// engine it follows the CPU's clock: `follow` runs it at a steady tick, and `Level` up to every edge
// of the pins that drive it.
import type { PinIo } from "../parts/devices.ts";

export interface Follower {
  /** Brings the plant up to the present (before an input changes, or when the page asks). */
  sync(): void;
}

/** `advance(seconds)` is called with the pins as they were since the last call. */
export function follow(io: PinIo, tickUs: number, advance: (dt: number) => void, tick?: () => void): Follower {
  let last = io.now();
  const step = Math.max(1, Math.round((tickUs / 1e6) * io.hz));
  const to = (cycle: number) => {
    if (cycle <= last) return;
    advance((cycle - last) / io.hz);
    last = cycle;
  };
  const beat = () => {
    to(io.now());
    tick?.();
    io.at(io.now() + step, beat);
  };
  io.at(last + step, beat);
  return { sync: () => to(io.now()) };
}

/** A pin's level kept until the plant has been brought up to its change. */
export class Level {
  private value: 0 | 1 | null;
  constructor(io: PinIo, pin: string | undefined, before: () => void) {
    this.value = pin ? io.level(pin) : null;
    if (pin)
      io.watch(pin, (level) => {
        before();
        this.value = level;
      });
  }
  get high(): boolean {
    return this.value === 1;
  }
  get now(): 0 | 1 | null {
    return this.value;
  }
}

/** A seeded noise source (mulberry32), 0…1: the same seed gives the same run. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Simulated seconds in steps of 50 ms: a state with it is told 20 times a second, for a chart. */
export const stamp = (io: PinIo): number => Math.round((io.now() / io.hz) * 20) / 20;
