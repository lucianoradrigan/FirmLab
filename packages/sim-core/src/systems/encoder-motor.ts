// Línea T, T2c.4: a gear motor with a quadrature encoder behind a TB6612FNG, inside the engine. The
// driver's truth table is dc-motor.ts's; here it is followed level by level, so a PWM averages by
// itself in the motor's own time constant. A and B are two square waves a quarter of a period apart:
// turning CW (positive), A rises first. Speed, constants and counts are ILLUSTRATIVE (a small gear
// motor with 11 pulses per motor turn and a 34:1 box): they are options, not measurements.
import type { DeviceState, PinDevice, PinIo } from "../parts/devices.ts";
import { clamp, follow, Level } from "./plant.ts";

export interface EncoderMotorSpec {
  /** Pulses of one channel per turn of the output shaft. */
  readonly pulsesPerTurn: number;
  /** Turns per minute at full duty without load, at the supply it is rated for. */
  readonly freeRpm: number;
  readonly tauRunS: number;
  readonly tauCoastS: number;
  readonly tauBrakeS: number;
}
export const ENCODER_MOTOR: EncoderMotorSpec = { pulsesPerTurn: 374, freeRpm: 200, tauRunS: 0.12, tauCoastS: 0.35, tauBrakeS: 0.04 };

/** Levels of A and B at a quadrature state (0…3), turning CW: A leads. */
export const quadrature = (state: number): readonly [0 | 1, 0 | 1] => {
  const s = ((state % 4) + 4) % 4;
  return [s === 1 || s === 2 ? 1 : 0, s === 2 || s === 3 ? 1 : 0];
};

export interface ShaftState {
  readonly rpm: number;
  readonly turns: number;
}

/** The shaft `dt` seconds later, towards `endRpm` with time constant `tau`: closed form. */
export function stepShaft(s: ShaftState, endRpm: number, tau: number, dt: number): ShaftState {
  const e = Math.exp(-dt / tau);
  return { rpm: endRpm + (s.rpm - endRpm) * e, turns: s.turns + (endRpm * dt + (s.rpm - endRpm) * tau * (1 - e)) / 60 };
}

/** An encoder's A and B on two pins: the edges of a tick, spread over the next one. */
export class QuadratureOut {
  /** The edges come this much later than the shaft's own movement: they are told once per tick. */
  static readonly TICK_US = 200;
  private readonly io: PinIo;
  private readonly put: (state: number) => void;
  private readonly perTurn: number;
  count = 0;
  edges = 0;
  constructor(io: PinIo, a: string, b: string, pulsesPerTurn: number) {
    this.io = io;
    this.perTurn = pulsesPerTurn * 4;
    this.put = (state) => {
      const [la, lb] = quadrature(state);
      io.drive(a, la);
      io.drive(b, lb);
    };
    this.put(0);
  }
  tell(turns: number): void {
    const { io, count } = this;
    const now = Math.floor(turns * this.perTurn);
    const n = Math.abs(now - count);
    const way = Math.sign(now - count);
    const from = io.now();
    const width = (QuadratureOut.TICK_US / 1e6) * io.hz;
    for (let i = 0; i < n; i++) {
      const state = count + way * (i + 1);
      if (i === 0) this.put(state);
      else io.at(from + Math.max(1, Math.round((width * i) / n)), () => this.put(state));
    }
    this.edges += n;
    this.count = now;
  }
}

export function encoderMotor(pins: Readonly<Record<string, string>>, io: PinIo, options: Readonly<Record<string, number>>): PinDevice | null {
  const [a, b] = [pins["A"], pins["B"]];
  if (!a || !b) return null;
  const spec: EncoderMotorSpec = { ...ENCODER_MOTOR, pulsesPerTurn: options["ppr"] ?? ENCODER_MOTOR.pulsesPerTurn, freeRpm: options["rpm"] ?? ENCODER_MOTOR.freeRpm };
  let load = clamp(options["load"] ?? 0, 0, 1);
  let supply = 1;
  let s: ShaftState = { rpm: 0, turns: 0 };
  const sync = () => plant.sync();
  const in1 = new Level(io, pins["AIN1"], sync);
  const in2 = new Level(io, pins["AIN2"], sync);
  const pwm = new Level(io, pins["PWMA"], sync);
  const stby = new Level(io, pins["STBY"], sync);
  const out = new QuadratureOut(io, a, b, spec.pulsesPerTurn);
  const plant = follow(
    io,
    QuadratureOut.TICK_US,
    (dt) => {
      const awake = pins["STBY"] ? stby.high : true;
      const dir = in1.high === in2.high ? 0 : in1.high ? 1 : -1;
      const drive = awake && dir !== 0 && pwm.high;
      // awake with a direction and PWM low, the driver brakes; averaged, that is the motor's own constant
      const tau = !awake || (!in1.high && !in2.high) ? spec.tauCoastS : dir === 0 ? spec.tauBrakeS : spec.tauRunS;
      s = stepShaft(s, drive ? dir * spec.freeRpm * supply * (1 - load) : 0, tau, dt);
    },
    () => out.tell(s.turns),
  );
  let last = "";
  return {
    input(v) {
      sync();
      if (typeof v["load"] === "number") load = clamp(v["load"], 0, 1);
      if (typeof v["supply"] === "number") supply = clamp(v["supply"], 0, 3);
    },
    poll(): DeviceState | null {
      sync();
      const state = { rpm: Math.round(s.rpm * 10) / 10, turns: Math.round(s.turns * 1000) / 1000, count: out.count, edges: out.edges, load };
      const key = JSON.stringify(state);
      if (key === last) return null;
      last = key;
      return state;
    },
  };
}
