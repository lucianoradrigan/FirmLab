// Línea T, T2c.9: a heater and its sensor, the plant of a slow PID: first order (its heat goes away in
// proportion to how much warmer than the room it is) with a transport delay before the sensor feels
// it. dT/dt = (P·u·R − (T − Ta)) / τ, solved in closed form. Figures ILLUSTRATIVE.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { clamp, follow, Level } from "./plant.ts";

export interface ThermalSpec {
  /** How many degrees above the room it ends at, at full power. */
  readonly gainC: number;
  readonly tauS: number;
  readonly delayS: number;
}
export const HOT_BED: ThermalSpec = { gainC: 80, tauS: 40, delayS: 3 };
/** The sensor's amplifier: 0–100 °C as 0–5 V. */
export const VOLTS_PER_C = 0.05;

export const stepHeat = (t: number, power: number, ambient: number, dt: number, spec: ThermalSpec): number => {
  const end = ambient + power * spec.gainC;
  return end + (t - end) * Math.exp(-dt / spec.tauS);
};

/** The sensor's reading `t` seconds after full power is switched on from the room's temperature. */
export const stepAnswer = (t: number, power: number, ambient: number, spec: ThermalSpec): number => ambient + (t <= spec.delayS ? 0 : power * spec.gainC * (1 - Math.exp(-(t - spec.delayS) / spec.tauS)));

/** The delay line: what the sensor reads is what the plate was `delayS` ago. */
export class ThermalPlant {
  plate: number;
  power = 0;
  ambient: number;
  readonly spec: ThermalSpec;
  private readonly line: number[];
  private readonly slotS: number;
  private pending = 0;
  constructor(ambient = 20, spec: ThermalSpec = HOT_BED, slotS = 0.05) {
    this.ambient = ambient;
    this.plate = ambient;
    this.spec = spec;
    this.slotS = slotS;
    this.line = Array.from({ length: Math.max(1, Math.round(spec.delayS / slotS)) }, () => ambient);
  }
  advance(dt: number): void {
    let left = dt;
    while (left > 1e-12) {
      const d = Math.min(left, this.slotS - this.pending);
      this.plate = stepHeat(this.plate, this.power, this.ambient, d, this.spec);
      this.pending += d;
      left -= d;
      if (this.pending >= this.slotS - 1e-9) {
        this.pending = 0;
        this.line.push(this.plate);
        this.line.shift();
      }
    }
  }
  get sensed(): number {
    return this.line[0] ?? this.plate;
  }
}

export function thermalPlate(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  if (!pins["HEAT"]) return null;
  const p = new ThermalPlant(options["ambient"] ?? 20, { ...HOT_BED, tauS: options["tau"] ?? HOT_BED.tauS, delayS: options["delay"] ?? HOT_BED.delayS });
  let draught = 0;
  const sync = () => plant.sync();
  const heat = new Level(io, pins["HEAT"], sync);
  const tell = () => pins["TEMP"] && io.volts?.(pins["TEMP"], clamp(p.sensed * VOLTS_PER_C, 0, 5));
  const plant = follow(
    io,
    10_000,
    (dt) => {
      // an open window: the plate ends lower for the same power
      p.power = (heat.high ? 1 : 0) - draught;
      p.advance(dt);
    },
    tell,
  );
  tell();
  let last = "";
  return {
    input(v) {
      sync();
      if (typeof v["draught"] === "number") draught = clamp(v["draught"], 0, 0.5);
      if (typeof v["ambient"] === "number") p.ambient = clamp(v["ambient"], -10, 40);
    },
    poll(): DeviceState | null {
      sync();
      const out = { plate: Math.round(p.plate * 10) / 10, sensed: Math.round(p.sensed * 10) / 10, heating: heat.high, draught };
      const key = JSON.stringify(out);
      if (key === last) return null;
      last = key;
      return out;
    },
  };
}
