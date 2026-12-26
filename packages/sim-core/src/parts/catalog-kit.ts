// Línea P, P2: the small tools the catalogue's devices share. A device is a part next to an engine
// (PinIo: the Uno's avr8js, QEMU's device server or a clock of the page), moved by the page's
// controls (numbers by name) and read back as a flat state.
import type { I2cDevice } from "../sensors/i2c.ts";
import type { DeviceState, PinDevice, PinIo } from "./devices.ts";

export type Pins = Readonly<Record<string, string>>;
export type Options = Readonly<Record<string, number>>;
export type Values = Readonly<Record<string, number>>;
export type DeviceMaker = (pins: Pins, io: PinIo, options: Options) => PinDevice | null;

export const round = (v: number, digits = 0): number => Math.round(v * 10 ** digits) / 10 ** digits;
export const limit = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const seconds = (io: PinIo): number => io.now() / io.hz;
export const cycles = (io: PinIo, us: number): number => Math.round((us / 1e6) * io.hz);

/** A device out of what the page sets and what it shows; `state` runs at each poll, and only a change is told. */
export function partDevice(input: (v: Values) => void, state: () => DeviceState): PinDevice {
  let last = "";
  return {
    input,
    poll() {
      const now = state();
      const key = JSON.stringify(now);
      if (key === last) return null;
      last = key;
      return now;
    },
  };
}

/** The controls' values as the page last set them, over their defaults. */
export function knobs<K extends string>(defaults: Readonly<Record<K, number>>, options: Options, changed: (now: Readonly<Record<K, number>>) => void): (v: Values) => void {
  const now: Record<K, number> = { ...defaults };
  const take = (v: Values) => {
    for (const k of Object.keys(defaults) as K[]) {
      const x = v[k];
      if (typeof x === "number" && Number.isFinite(x)) now[k] = x;
    }
    changed(now);
  };
  take(options);
  return take;
}

/** A chip on the engine's I²C bus: null where the engine has none. */
export function onBus<D extends I2cDevice>(io: PinIo, chip: D, input: (v: Values) => void, state: () => DeviceState): PinDevice | null {
  if (!io.attach) return null;
  io.attach(chip);
  return partDevice(input, state);
}
