// Línea T, T1.4–T1.5: where a view is in a run. Engines report the pins in batches, some time after
// they changed, so the view draws a little behind the program: at `lag` of simulated time, where
// everything is already known, and at an even pace. The student can also stop the view on a past
// instant; the program goes on (or is paused) meanwhile. The wall clock comes in with each call.
import type { DeviceState } from "./parts/devices.ts";
import { PinTimeline, TIMELINE_HORIZON_MS, Track } from "./timeline.ts";
import type { PinEvent } from "./types.ts";

/**
 * avr8js measures its pins over windows of 50 ms and runs in slices of 10 ms of wall time: with this
 * much simulated time behind, nothing comes too late to be drawn.
 */
const lagOf = (rate: number) => 60 + 20 * Math.max(1, rate);
/** How long a still view averages an LED's light: about a frame. */
export const STILL_FRAME_MS = 17;
const DEVICE_CAPACITY = 2048;

export interface Frame {
  /** The stretch of simulated time this frame shows. */
  readonly from: number;
  readonly to: number;
}

export class Playback {
  pins = new PinTimeline();
  private devices = new Map<string, Track<DeviceState>>();
  private anchor = { sim: 0, wall: 0 };
  private requested = 1;
  private achieved = 1;
  private pacedAt = -Infinity;
  private past: number | null = null;
  private runs = 0;
  private halted = true;

  /** A new run, or a reset: time starts again at 0. */
  restart(wall: number): void {
    this.pins = new PinTimeline();
    this.devices = new Map();
    this.anchor = { sim: 0, wall };
    this.past = null;
    this.runs++;
    this.halted = false;
    this.achieved = this.requested;
  }

  /** The run ended: everything is known, up to its last instant. What it left can still be gone over. */
  halt(wall: number): void {
    if (this.halted) return;
    this.anchor = { sim: this.now(wall), wall };
    this.halted = true;
  }

  private get lag(): number {
    return this.halted ? 0 : lagOf(this.requested);
  }

  get rate(): number {
    return this.requested;
  }

  setRate(rate: number, wall: number): void {
    this.anchor = { sim: this.now(wall), wall };
    this.requested = rate;
    this.achieved = rate;
    this.pacedAt = wall;
  }

  /** The measured ratio of the last second. One measured across a change of pace says nothing. */
  speed(ratio: number, wall: number): void {
    if (this.requested === 0 || wall - this.pacedAt < 1000) return;
    this.anchor = { sim: this.now(wall), wall };
    this.achieved = ratio;
  }

  /** The engine's own time, from a message that says it. */
  sync(at: number, wall: number): void {
    this.anchor = { sim: at, wall };
    this.pins.extend(at);
  }

  pin(e: PinEvent, wall: number): void {
    this.pins.push(e);
    const now = this.now(wall);
    // Ahead of our estimate, or so far behind that the view would miss it: the engine is right.
    if (e.at > now) this.anchor = { sim: e.at, wall };
    else if (now - e.at > this.lag) this.anchor = { sim: e.at + this.lag, wall };
  }

  /** A device's state has no time of its own: it is as old as its message. */
  device(id: string, state: DeviceState, wall: number): void {
    let track = this.devices.get(id);
    if (!track) {
      track = new Track(DEVICE_CAPACITY);
      this.devices.set(id, track);
    }
    track.push(Math.max(0, this.now(wall) - this.lag), state);
  }

  /** The program's simulated time, estimated between its messages. */
  now(wall: number): number {
    if (this.halted) return this.anchor.sim;
    return this.anchor.sim + Math.max(0, wall - this.anchor.wall) * Math.min(this.requested, this.achieved);
  }

  /** The stretch the student can go back over. */
  range(wall: number): { from: number; to: number } {
    const to = Math.max(0, this.now(wall) - this.lag);
    const kept = this.pins.range();
    return { from: Math.min(to, Math.max(kept.from, to - TIMELINE_HORIZON_MS, 0)), to };
  }

  get live(): boolean {
    return this.past === null;
  }

  /** The view stops at `t`, inside what is kept. */
  seek(t: number, wall: number): void {
    const { from, to } = this.range(wall);
    this.past = Math.max(from, Math.min(to, t));
  }

  goLive(): void {
    this.past = null;
  }

  /** The instant shown, without moving it. */
  position(wall: number): number {
    return this.past ?? Math.max(0, this.now(wall) - this.lag);
  }

  /**
   * The frames of one view: each starts where that view's last one ended, so a pulse shorter than a
   * frame is in one of them.
   */
  frames(): (wall: number) => Frame {
    let shown = 0;
    let run = this.runs;
    return (wall) => {
      if (run !== this.runs) {
        run = this.runs;
        shown = 0;
      }
      const to = this.position(wall);
      if (this.past !== null) return { from: Math.max(0, to - STILL_FRAME_MS), to };
      const from = to > shown && to - shown < 1000 ? shown : to - STILL_FRAME_MS;
      shown = to;
      return { from: Math.max(0, from), to };
    };
  }

  deviceAt(id: string, t: number): DeviceState | undefined {
    return this.devices.get(id)?.valueAt(t);
  }

  deviceIds(): Iterable<string> {
    return this.devices.keys();
  }
}
