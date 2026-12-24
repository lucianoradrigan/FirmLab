// A clock with pins and no CPU, for the plants' tests: a ClockIo that writes down what a device drives.
import { ClockIo } from "../parts/clock-io.ts";
import type { I2cDevice } from "../sensors/i2c.ts";

export class FakeIo extends ClockIo {
  /** Every level a device drove: pin, level, seconds. */
  readonly driven: { pin: string; level: 0 | 1; t: number }[] = [];
  readonly analog = new Map<string, number>();
  readonly bus: I2cDevice[] = [];
  override drive = (pin: string, level: 0 | 1) => void this.driven.push({ pin, level, t: this.now() / this.hz });
  volts = (pin: string, v: number) => void this.analog.set(pin, v);
  override attach = (d: I2cDevice) => void this.bus.push(d);
  run(seconds: number): void {
    this.advance(seconds);
  }
  /** A PWM on a pin for a while. */
  burst(pin: string, duty: number, seconds: number, hz = 1000): void {
    for (let i = 0; i < Math.round(seconds * hz); i++) {
      if (duty > 0) this.set(pin, 1);
      this.run(duty / hz);
      if (duty < 1) this.set(pin, 0);
      this.run((1 - duty) / hz);
    }
  }
}
