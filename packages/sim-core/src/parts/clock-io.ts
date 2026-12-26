// Línea T, T2d: pins and a clock for a device that is not next to a CPU. Whoever holds it says how much
// simulated time went by (`advance`) and what the program drives (`set`, `pwm`): the Pi's engine, whose
// Python has no cycles, and the page, for an emulator that reports a pin as a frequency and a duty.
import type { I2cDevice } from "../sensors/i2c.ts";
import type { PinState } from "../types.ts";
import type { PinIo } from "./devices.ts";

interface Wave {
  high: number;
  period: number;
}

export class ClockIo implements PinIo {
  readonly hz = 16_000_000;
  private t = 0;
  private queue: { at: number; fn: () => void }[] = [];
  private readonly levels = new Map<string, 0 | 1 | null>();
  private readonly watchers = new Map<string, ((l: 0 | 1 | null, c: number) => void)[]>();
  private readonly waves = new Map<string, Wave>();
  now = (): number => this.t;
  level = (pin: string): 0 | 1 | null => this.levels.get(pin) ?? null;
  watch = (pin: string, fn: (l: 0 | 1 | null, c: number) => void): void => void this.watchers.set(pin, [...(this.watchers.get(pin) ?? []), fn]);
  /** What a device tells the program. Nobody listens here: a device that needs it runs next to a CPU. */
  drive(_pin: string, _level: 0 | 1): void {}
  attach?(device: I2cDevice): void;
  /** P6: a voltage on an analog input, where whoever holds the clock can put it. */
  volts?(pin: string, volts: number): void;
  at = (cycle: number, fn: () => void): void => void this.queue.push({ at: Math.max(cycle, this.t + 1), fn });

  /** The program writes a pin (null: it lets go of it). */
  set(pin: string, level: 0 | 1 | null): void {
    this.waves.delete(pin);
    this.put(pin, level);
  }
  /** A PWM until the next change: a new duty starts with the next period, as in the chips' timers. */
  pwm(pin: string, hz: number, duty: number): void {
    if (hz <= 0 || duty <= 0 || duty >= 1) return this.set(pin, duty >= 1 ? 1 : 0);
    const period = Math.round(this.hz / hz);
    const high = Math.max(1, Math.round(period * duty));
    const running = this.waves.get(pin);
    if (running) return void Object.assign(running, { period, high });
    const wave: Wave = { period, high };
    this.waves.set(pin, wave);
    const turn = () => {
      if (this.waves.get(pin) !== wave) return;
      const from = this.t;
      const { high: up, period: whole } = wave;
      this.put(pin, 1);
      this.at(from + up, () => {
        if (this.waves.get(pin) !== wave) return;
        this.put(pin, 0);
        this.at(from + whole, turn);
      });
    };
    turn();
  }
  /** A pin as an engine reports it. */
  report(pin: string, state: PinState): void {
    if (state.kind === "digital") this.set(pin, state.level);
    else if (state.kind === "pwm") this.pwm(pin, state.hz, state.duty);
  }
  advance(seconds: number): void {
    const end = this.t + Math.round(seconds * this.hz);
    for (;;) {
      let next = -1;
      for (let i = 0; i < this.queue.length; i++) if (this.queue[i]!.at <= end && (next < 0 || this.queue[i]!.at < this.queue[next]!.at)) next = i;
      if (next < 0) break;
      const [e] = this.queue.splice(next, 1);
      this.t = Math.max(this.t, e!.at);
      e!.fn();
    }
    this.t = end;
  }
  private put(pin: string, level: 0 | 1 | null): void {
    if (this.level(pin) === level) return;
    this.levels.set(pin, level);
    for (const fn of this.watchers.get(pin) ?? []) fn(level, this.t);
  }
}
