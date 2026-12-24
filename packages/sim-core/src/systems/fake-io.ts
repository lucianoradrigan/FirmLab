// A clock with pins and no CPU, for the plants' tests.
import type { PinIo } from "../parts/devices.ts";
import type { I2cDevice } from "../sensors/i2c.ts";

export class FakeIo implements PinIo {
  readonly hz = 16_000_000;
  private t = 0;
  private queue: { at: number; fn: () => void }[] = [];
  private readonly levels = new Map<string, 0 | 1 | null>();
  private readonly watchers = new Map<string, ((l: 0 | 1 | null, c: number) => void)[]>();
  /** Every level a device drove: pin, level, seconds. */
  readonly driven: { pin: string; level: 0 | 1; t: number }[] = [];
  readonly analog = new Map<string, number>();
  readonly bus: I2cDevice[] = [];
  now = () => this.t;
  level = (pin: string) => this.levels.get(pin) ?? null;
  watch = (pin: string, fn: (l: 0 | 1 | null, c: number) => void) => void this.watchers.set(pin, [...(this.watchers.get(pin) ?? []), fn]);
  drive = (pin: string, level: 0 | 1) => void this.driven.push({ pin, level, t: this.t / this.hz });
  volts = (pin: string, v: number) => void this.analog.set(pin, v);
  attach = (d: I2cDevice) => void this.bus.push(d);
  at = (cycle: number, fn: () => void) => void this.queue.push({ at: Math.max(cycle, this.t + 1), fn });
  /** The program writes a pin. */
  set(pin: string, level: 0 | 1): void {
    if (this.level(pin) === level) return;
    this.levels.set(pin, level);
    for (const fn of this.watchers.get(pin) ?? []) fn(level, this.t);
  }
  run(seconds: number): void {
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
  /** A PWM on a pin for a while. */
  pwm(pin: string, duty: number, seconds: number, hz = 1000): void {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      if (duty > 0) this.set(pin, 1);
      this.run(duty / hz);
      if (duty < 1) this.set(pin, 0);
      this.run((1 - duty) / hz);
    }
  }
}
