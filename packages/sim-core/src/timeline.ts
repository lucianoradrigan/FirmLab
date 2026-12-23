// Línea T, T1.1: what a run did, kept so a view can draw it at any instant of the last minute: at
// the moment, slowed down or going back. Simulated time in, no clock of its own. Going back shows
// what was recorded; it never undoes the program.
import { dutyOf } from "./parts/pins.ts";
import type { PinEvent, PinState } from "./types.ts";

export interface TimelineOptions {
  readonly capacityPerPin?: number;
  readonly horizonMs?: number;
}

export const TIMELINE_CAPACITY = 4096;
export const TIMELINE_HORIZON_MS = 60_000;

/** The changes of one value: a ring buffer of the last `capacity`, found by binary search. */
export class Track<T> {
  private at: Float64Array;
  private values: (T | undefined)[];
  private readonly capacity: number;
  private head = 0;
  private count = 0;
  /** Changes that went out of the buffer, all of them. */
  evicted = 0;

  constructor(capacity: number) {
    this.capacity = Math.max(2, Math.floor(capacity));
    this.at = new Float64Array(Math.min(64, this.capacity));
    this.values = new Array<T | undefined>(this.at.length);
  }

  get length(): number {
    return this.count;
  }

  /** A change at `t`; one earlier than the last (it cannot be, on one pin) counts as at the last. */
  push(t: number, value: T): void {
    const last = this.count ? this.timeOf(this.count - 1) : -Infinity;
    if (this.count === this.at.length && this.count < this.capacity) this.grow();
    if (this.count === this.capacity) {
      this.head = (this.head + 1) % this.at.length;
      this.count--;
      this.evicted++;
    }
    const i = (this.head + this.count) % this.at.length;
    this.at[i] = Math.max(t, last);
    this.values[i] = value;
    this.count++;
  }

  private grow(): void {
    const size = Math.min(this.capacity, this.at.length * 2);
    const at = new Float64Array(size);
    const values = new Array<T | undefined>(size);
    for (let i = 0; i < this.count; i++) {
      at[i] = this.timeOf(i);
      values[i] = this.nth(i);
    }
    this.at = at;
    this.values = values;
    this.head = 0;
  }

  /** The time of the i-th change kept, 0 the oldest. */
  timeOf(i: number): number {
    return this.at[(this.head + i) % this.at.length] ?? 0;
  }

  nth(i: number): T | undefined {
    return this.values[(this.head + i) % this.at.length];
  }

  /** The last change at or before `t`, or -1. */
  indexAt(t: number): number {
    let lo = 0;
    let hi = this.count;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.timeOf(mid) <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  }

  valueAt(t: number): T | undefined {
    const i = this.indexAt(t);
    return i < 0 ? undefined : this.nth(i);
  }
}

export class PinTimeline {
  private readonly tracks = new Map<string, Track<PinState>>();
  private readonly capacity: number;
  private readonly horizonMs: number;
  private last = 0;

  constructor(options: TimelineOptions = {}) {
    this.capacity = options.capacityPerPin ?? TIMELINE_CAPACITY;
    this.horizonMs = options.horizonMs ?? TIMELINE_HORIZON_MS;
  }

  push(e: PinEvent): void {
    let track = this.tracks.get(e.pin);
    if (!track) {
      track = new Track(this.capacity);
      this.tracks.set(e.pin, track);
    }
    track.push(e.at, e.state);
    if (e.at > this.last) this.last = e.at;
  }

  /** Simulated time went on without a change: what is known reaches up to here. */
  extend(at: number): void {
    if (at > this.last) this.last = at;
  }

  pins(): Iterable<string> {
    return this.tracks.keys();
  }

  /** The state of a pin at `t`; undefined before its first change kept. O(log n). */
  stateAt(pin: string, t: number): PinState | undefined {
    return this.tracks.get(pin)?.valueAt(t);
  }

  /** Every pin's state at `t`. */
  statesAt(t: number): Map<string, PinState> {
    const out = new Map<string, PinState>();
    for (const [pin, track] of this.tracks) {
      const state = track.valueAt(t);
      if (state) out.set(pin, state);
    }
    return out;
  }

  /** The fraction of time high in [t0, t1]: levels and duties, integrated. With t1 = t0, the state's. */
  meanDuty(pin: string, t0: number, t1: number): number {
    const track = this.tracks.get(pin);
    if (!track) return 0;
    let i = track.indexAt(t1);
    if (i < 0) return 0;
    if (t1 <= t0) return dutyOf(track.nth(i));
    let sum = 0;
    let end = t1;
    for (; i >= 0 && end > t0; i--) {
      const from = Math.max(t0, track.timeOf(i));
      sum += dutyOf(track.nth(i)) * (end - from);
      end = from;
    }
    return sum / (t1 - t0);
  }

  /**
   * The stretch that can be shown whole: up to the horizon, or less when a pin that changed too
   * much lost its older changes.
   */
  range(): { from: number; to: number } {
    let from = Math.max(0, this.last - this.horizonMs);
    for (const track of this.tracks.values()) if (track.evicted > 0) from = Math.max(from, track.timeOf(0));
    return { from: Math.min(from, this.last), to: this.last };
  }

  /** Changes no longer kept, for lack of room: never lost in silence. */
  get dropped(): number {
    let n = 0;
    for (const track of this.tracks.values()) n += track.evicted;
    return n;
  }

  /** Changes kept now, over every pin. */
  get size(): number {
    let n = 0;
    for (const track of this.tracks.values()) n += track.length;
    return n;
  }
}
