// Línea T, T2d.7: one axis of a CNC: a NEMA 17 on a lead screw of 8 mm a turn, a switch at its start
// and a hard stop beyond each end. The motor loses its steps against a stop, and the program does not
// know. The carriage starts wherever someone left it: that is what homing is for.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { clamp, Level, stamp } from "./plant.ts";
import { pulse, ROTOR_START, STEP_DRIVERS, STEPS_PER_TURN } from "./step-dir.ts";

export const CNC = { leadMm: 8, microsteps: 16, travelMm: 100, stopMm: 3 } as const;
export const MM_PER_PULSE = CNC.leadMm / (STEPS_PER_TURN * CNC.microsteps);

export function cncAxis(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  const [step, home] = [pins["STEP"], pins["HOME"]];
  if (!step || !pins["DIR"] || !home) return null;
  const at = (mm: number) => Math.round(mm / MM_PER_PULSE);
  const [low, high] = [at(-CNC.stopMm), at(CNC.travelMm + CNC.stopMm)];
  let rotor = { ...ROTOR_START, position: at(options["start"] ?? 37.3) };
  let crashes = 0;
  let against = false;
  let edge: number | null = null;
  const dir = new Level(io, pins["DIR"], () => {});
  const enable = new Level(io, pins["ENABLE"], () => {});
  // normally closed, to GND: it opens (the pull-up wins) at the start, or if its wire breaks
  const tell = () => io.drive(home, rotor.position <= 0 ? 1 : 0);
  io.watch(step, (level, cycle) => {
    const t = cycle / io.hz;
    const width = edge === null ? Number.POSITIVE_INFINITY : (t - edge) * 1e6;
    edge = t;
    if (level !== 1 || width < STEP_DRIVERS.a4988.minPulseUs - 1e-6 || (pins["ENABLE"] && enable.now !== 0)) return;
    rotor = pulse(rotor, t, dir.high ? 1 : -1, CNC.microsteps);
    const held = clamp(rotor.position, low, high);
    const pushing = held !== rotor.position;
    if (pushing) {
      if (!against) crashes++;
      rotor = { ...rotor, position: held, lost: rotor.lost + 1, rate: 0, part: 0 };
    }
    against = pushing;
    tell();
  });
  tell();
  let last = "";
  return {
    input(v) {
      // the carriage moved by hand, with the power off
      if (typeof v["place"] === "number") {
        rotor = { ...ROTOR_START, position: at(clamp(v["place"], 0, CNC.travelMm)) };
        crashes = 0;
        tell();
      }
    },
    poll(): DeviceState | null {
      const out = { t: stamp(io), mm: Math.round(rotor.position * MM_PER_PULSE * 10000) / 10000, home: rotor.position <= 0, lost: rotor.lost, crashes, against };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
