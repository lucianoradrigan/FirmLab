// Línea T, T2d.3: a shaft with a magnet over an AS5600: the page turns it, the program reads the angle.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { As5600, type Magnet } from "../sensors/as5600.ts";
import { clamp, follow, seeded, stamp } from "./plant.ts";

const MAGNETS: readonly Magnet[] = ["none", "weak", "good", "strong"];
/** How much the angle dances, in counts: ILLUSTRATIVE. Without a magnet it means nothing. */
const NOISE: Readonly<Record<Magnet, number>> = { none: 2048, weak: 12, good: 1, strong: 6 };

export function magnetShaft(io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  if (!io.attach) return null;
  const sensor = new As5600();
  io.attach(sensor);
  const rnd = seeded(options["seed"] ?? 7);
  let rpm = options["rpm"] ?? 20;
  let magnet: Magnet = "good";
  let turns = 0;
  const tell = () => sensor.set(turns, magnet, (rnd() * 2 - 1) * NOISE[magnet]);
  const plant = follow(io, 1000, (dt) => void (turns += (rpm / 60) * dt), tell);
  tell();
  let last = "";
  return {
    input(v) {
      plant.sync();
      if (typeof v["rpm"] === "number") rpm = clamp(v["rpm"], -300, 300);
      if (typeof v["magnet"] === "number") magnet = MAGNETS[v["magnet"]] ?? "good";
    },
    poll(): DeviceState | null {
      plant.sync();
      const out = { t: stamp(io), turns: Math.round(turns * 1e4) / 1e4, degrees: Math.round((turns - Math.floor(turns)) * 3600) / 10, rpm, magnet };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
