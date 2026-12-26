// Línea P, P3, batch 3: what moves things. Two bridges with the same two motors, so that what each one
// keeps for itself shows; a solenoid that heats up; a pump that must not run dry; a four-wire fan.
import { stepShaft, type ShaftState } from "../systems/encoder-motor.ts";
import { follow, Level } from "../systems/plant.ts";
import { type DeviceMaker, knobs, limit, partDevice, round, seconds } from "./catalog-kit.ts";
import type { PinIo } from "./devices.ts";

/** The usual yellow gear motor: 200 turns a minute at 6 V, 200 mA running and 1 A stalled. Illustrative. */
export const GEARED = { volts: 6, rpm: 200, runAmps: 0.2, stallAmps: 1, tauS: 0.12, coastS: 0.5 } as const;
/** What the bridge keeps: TI's 360 mΩ (page 1); ST's saturation, 1.8 V at 1 A at least and 4.9 V at 2 A at most (page 5). */
export const DROPS = [(amps: number) => 0.36 * amps, (amps: number) => (amps <= 0 ? 0 : 1.4 + 1.1 * amps)] as const;

/** One bridge of a driver: +1, -1, 0 for a brake, or null when it lets the motor go. */
type Command = () => 1 | -1 | 0 | null;
const DRV8833_OF = (a: Level, b: Level): Command => () => (a.high && b.high ? 0 : a.high ? 1 : b.high ? -1 : null);
const L298_OF = (en: Level, a: Level, b: Level): Command => () => (!en.high ? null : a.high === b.high ? 0 : a.high ? 1 : -1);

const bridges =
  (kind: 0 | 1): DeviceMaker =>
  (pins, io, options) => {
    const names = kind === 0 ? ["AIN1", "AIN2", "BIN1", "BIN2"] : ["ENA", "IN1", "IN2", "ENB", "IN3", "IN4"];
    if (names.some((n) => !pins[n])) return null;
    let volts = 6;
    let load = 0;
    const sync = () => plant.sync();
    const lines = names.map((n) => new Level(io, pins[n], sync));
    const sleep = new Level(io, pins["SLEEP"], sync);
    const awake = () => !pins["SLEEP"] || sleep.high;
    const commands: Command[] = kind === 0 ? [DRV8833_OF(lines[0]!, lines[1]!), DRV8833_OF(lines[2]!, lines[3]!)] : [L298_OF(lines[0]!, lines[1]!, lines[2]!), L298_OF(lines[3]!, lines[4]!, lines[5]!)];
    const amps = () => GEARED.runAmps + (GEARED.stallAmps - GEARED.runAmps) * load;
    const left = () => Math.max(0, volts - DROPS[kind](amps()));
    const shafts: ShaftState[] = [{ rpm: 0, turns: 0 }, { rpm: 0, turns: 0 }];
    // PWM that alternates driving with letting go or braking: averaged, the motor's own constant.
    const driven = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    const plant = follow(io, 500, (dt) => {
      commands.forEach((command, i) => {
        const way = awake() ? command() : null;
        if (way) driven[i] = seconds(io);
        const pwm = seconds(io) - driven[i]! < 0.005;
        const tau = way || way === 0 || pwm ? GEARED.tauS : GEARED.coastS;
        shafts[i] = stepShaft(shafts[i]!, way ? ((way * GEARED.rpm * left()) / GEARED.volts) * (1 - load) : 0, tau, dt);
      });
    });
    return partDevice(
      knobs({ volts: 6, load: 0 }, options, (v) => {
        plant.sync();
        volts = v.volts;
        load = limit(v.load, 0, 1);
      }),
      () => {
        plant.sync();
        return { rpmA: Math.round(shafts[0]!.rpm) + 0, rpmB: Math.round(shafts[1]!.rpm) + 0, left: round(left(), 2), heat: round((volts - left()) * amps() * 2, 2) };
      },
    );
  };

/** ZHO-0420S: 1.1 A at 5 V, one second on and three off, 65 °C of rise at most. Kept on, four times that. */
export const SOLENOID = { amps: 1.1, onS: 1, offS: 3, riseMax: 65, riseAlways: 260, tauS: 60 } as const;
const solenoid: DeviceMaker = (pins, io, options) => {
  if (!pins["IN"]) return null;
  let rise = 0;
  let onAt: number | null = null;
  let longest = 0;
  let strokes = 0;
  const gate = new Level(io, pins["IN"], () => plant.sync());
  const plant = follow(io, 5000, (dt) => {
    const on = gate.high;
    if (on && onAt === null) {
      onAt = seconds(io);
      strokes++;
    }
    if (on && onAt !== null) longest = Math.max(longest, seconds(io) - onAt);
    if (!on) onAt = null;
    const end = on ? SOLENOID.riseAlways : 0;
    rise = end + (rise - end) * Math.exp(-dt / SOLENOID.tauS);
  });
  return partDevice(
    knobs({ warm: 0 }, options, (v) => {
      if (v.warm > 0) rise = v.warm;
    }),
    () => {
      plant.sync();
      return { out: gate.high, strokes, rise: Math.round(rise), hot: rise > SOLENOID.riseMax, longest: round(longest, 1) };
    },
  );
};

/** DFRobot's small pump: 80 to 100 L/h; dry, nothing cools it. */
export const PUMP = { litresPerHour: 90, dryS: 5 } as const;
const pump: DeviceMaker = (pins, io, options) => {
  if (!pins["IN"]) return null;
  let tank = 500;
  let given = 0;
  let dryFor = 0;
  const gate = new Level(io, pins["IN"], () => plant.sync());
  const plant = follow(io, 5000, (dt) => {
    if (!gate.high) return;
    const ml = Math.min(tank, (PUMP.litresPerHour / 3.6) * dt);
    tank -= ml;
    given += ml;
    if (tank <= 0) dryFor += dt;
  });
  return partDevice(
    knobs({ tank: 500 }, options, (v) => {
      plant.sync();
      tank = v.tank;
    }),
    () => {
      plant.sync();
      return { on: gate.high, given: Math.round(given), left: Math.round(tank), dry: gate.high && tank <= 0, harm: dryFor > PUMP.dryS };
    },
  );
};

/** Noctua's NF-A12x25: 2000 rpm at 100 %, 450 at 20 %, straight in between; its signal wants 21 to 28 kHz (pages 6 and 7). */
export const FAN = { max: 2000, min: 450, from: 0.2, hz: [21_000, 28_000], tauS: 0.6 } as const;
export const fanRpm = (duty: number): number => (duty <= 0.01 ? 0 : duty < FAN.from ? (FAN.min * duty) / FAN.from : FAN.min + ((FAN.max - FAN.min) * (duty - FAN.from)) / (1 - FAN.from));
/** The duty and the frequency of a pin, over each stretch of 10 ms. */
class Duty {
  duty = 1;
  hz = 0;
  private high = 0;
  private rises = 0;
  private from: number;
  private at: number;
  private level: 0 | 1 | null;
  private readonly io: PinIo;
  constructor(io: PinIo, pin: string) {
    this.io = io;
    this.from = this.at = io.now();
    this.level = io.level(pin);
    io.watch(pin, (level, cycle) => {
      this.take(cycle);
      if (level === 1) this.rises++;
      this.level = level;
    });
  }
  private take(cycle: number): void {
    // Unwired or an input, the fan's own pull-up holds it high: full speed.
    if (this.level !== 0) this.high += cycle - this.at;
    this.at = cycle;
  }
  read(): void {
    const now = this.io.now();
    this.take(now);
    const span = now - this.from;
    if (span <= 0) return;
    this.duty = this.high / span;
    this.hz = (this.rises * this.io.hz) / span;
    this.high = this.rises = 0;
    this.from = now;
  }
}
const fan: DeviceMaker = (pins, io, options) => {
  const [pwm, tach] = [pins["PWM"], pins["TACH"]];
  if (!pwm || !tach) return null;
  const signal = new Duty(io, pwm);
  let blocked = false;
  let rpm = 0;
  let turns = 0;
  let sinceRead = 0;
  let told: 0 | 1 = 1;
  io.drive(tach, 1);
  follow(io, 500, (dt) => {
    sinceRead += dt;
    if (sinceRead >= 0.01) {
      signal.read();
      sinceRead = 0;
    }
    const end = blocked ? 0 : fanRpm(signal.duty);
    rpm = blocked ? 0 : end + (rpm - end) * Math.exp(-dt / FAN.tauS);
    turns += (rpm / 60) * dt;
    const level = Math.floor(turns * 4) % 2 === 0 ? 1 : 0; // two cycles for each turn (page 3)
    if (level !== told) io.drive(tach, (told = level));
  });
  return partDevice(
    knobs({ blocked: 0 }, options, (v) => {
      blocked = v.blocked >= 0.5;
    }),
    () => ({ rpm: Math.round(rpm), duty: Math.round(signal.duty * 100), khz: round(signal.hz / 1000, 1), wrong: signal.hz > 0 && (signal.hz < FAN.hz[0] || signal.hz > FAN.hz[1]) }),
  );
};

export const DRIVE_DEVICES = { drv8833: bridges(0), l298: bridges(1), solenoid, pump, "fan-4wire": fan } as const satisfies Readonly<Record<string, DeviceMaker>>;
