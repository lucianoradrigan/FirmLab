// Línea T, T2d: a device beside an emulator that cannot run one next to its CPU (QEMU tells each pin as
// a frequency and a duty). It runs in the page, on the clock the page gives it, and it only listens: a
// device whose answer the program needs (an encoder, a limit switch) does not belong here.
import type { PinState } from "../types.ts";
import { ClockIo } from "./clock-io.ts";
import { createDevice, type DeviceModel, type DeviceState, type PinDevice } from "./devices.ts";

/** The models that need nothing back from the program's side. */
export const LISTENERS: ReadonlySet<DeviceModel> = new Set(["esc", "mosfet-load"]);

export class PagePlant {
  private readonly io = new ClockIo();
  private readonly device: PinDevice;
  constructor(model: DeviceModel, pins: Readonly<Record<string, string>>, options: Readonly<Record<string, number>> = {}) {
    const device = LISTENERS.has(model) ? createDevice(model, pins, this.io, options) : null;
    if (!device) throw new Error(`${model} cannot run in the page`);
    this.device = device;
  }
  /** A pin, as the emulator told it. */
  pin(pin: string, state: PinState): void {
    this.io.report(pin, state);
  }
  input(values: Readonly<Record<string, number>>): void {
    this.device.input(values);
  }
  /** `seconds` of simulated time later: its state when it changed, else null. */
  advance(seconds: number): DeviceState | null {
    this.io.advance(seconds);
    return this.device.poll();
  }
}
