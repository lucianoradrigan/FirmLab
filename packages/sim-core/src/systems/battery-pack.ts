// Línea T, T2c: a LiPo pack feeding a motor through its driver, with a divider that takes a third of
// its voltage to an analog pin. Time can go faster for the battery only (`fast`): a real pack takes
// most of an hour, and the page says how much faster this one runs.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { type BatterySpec, freshBattery, LIPO_1500, stepBattery } from "../power/battery.ts";
import { clamp, follow, Level, stamp } from "./plant.ts";

export const DIVIDER = 3;

export function batteryPack(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  if (!pins["LOAD"]) return null;
  let spec: BatterySpec = { ...LIPO_1500, cells: ([1, 2, 3].includes(options["cells"] ?? 3) ? (options["cells"] ?? 3) : 3) as 1 | 2 | 3 };
  const fast = options["fast"] ?? 60;
  let amps = options["amps"] ?? 3;
  let s = freshBattery(spec, options["soc"] ?? 1);
  let mean = 0;
  const sync = () => plant.sync();
  const load = new Level(io, pins["LOAD"], sync);
  const tell = () => pins["VBAT"] && io.volts?.(pins["VBAT"], clamp(s.volts / DIVIDER, 0, 5));
  const plant = follow(
    io,
    5000,
    (dt) => {
      // the motor's inductance smooths the PWM: the pack sees the average
      mean += ((load.high ? amps : 0) - mean) * (1 - Math.exp(-dt / 0.02));
      s = stepBattery(s, mean, dt * 1000 * fast, spec);
    },
    tell,
  );
  tell();
  let last = "";
  return {
    input(v) {
      sync();
      const cells = v["cells"];
      if ((cells === 1 || cells === 2 || cells === 3) && cells !== spec.cells) {
        spec = { ...spec, cells };
        s = freshBattery(spec);
      }
      if (typeof v["soc"] === "number") s = freshBattery(spec, clamp(v["soc"], 0, 1));
      if (typeof v["amps"] === "number") amps = clamp(v["amps"], 0, 60);
      tell();
    },
    poll(): DeviceState | null {
      sync();
      const out = { t: stamp(io), cells: spec.cells, soc: Math.round(s.soc * 1000) / 10, volts: Math.round(s.volts * 100) / 100, perCell: Math.round(s.perCell * 100) / 100, amps: Math.round(s.amps * 100) / 100, flags: s.flags.join(" "), fast };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
