import { describe, expect, it } from "vitest";
import { type MotorState, motorFromPins } from "./dc-motor.ts";
import { GEAR_MOTOR_DYNAMICS as SPEC, MotorTrack, type MotorShaft, STILL_SHAFT, stepMotor } from "./dc-motor-dynamics.ts";

const digital = (level: 0 | 1) => ({ kind: "digital", level }) as const;
const pwm = (duty: number) => ({ kind: "pwm", duty, hz: 490 }) as const;
const drive = (a: 0 | 1, b: 0 | 1, duty = 1): MotorState => motorFromPins({ in1: digital(a), in2: digital(b), pwm: pwm(duty) });
const CW = drive(1, 0);
const CCW = drive(0, 1);
const run = (s: MotorShaft, target: MotorState, ms: number, load = 0, step = ms) => {
  for (let t = 0; t < ms - 1e-9; t += step) s = stepMotor(s, target, step, load);
  return s;
};

describe("the motor's shaft (T2.1)", () => {
  it("one step of 100 ms is a hundred of 1 ms", () => {
    for (const target of [CW, CCW, drive(1, 1), drive(0, 0)])
      for (const load of [0, 0.4, 1]) {
        const from = { ...STILL_SHAFT, rpm: 87, angleRad: 3 };
        const one = run(from, target, 100, load);
        const many = run(from, target, 100, load, 1);
        expect(Math.abs(one.rpm - many.rpm)).toBeLessThan(1e-9);
        expect(Math.abs(one.angleRad - many.angleRad)).toBeLessThan(1e-9);
      }
  });

  it("gets to full speed, and one minute there is as many turns as its rpm", () => {
    const s = run(STILL_SHAFT, CW, 5000);
    expect(s.rpm).toBeCloseTo(SPEC.freeRpm, 6);
    expect(s.currentMa).toBeCloseTo(SPEC.fullMa, 3);
    const later = run(s, CW, 60_000);
    expect((later.angleRad - s.angleRad) / (2 * Math.PI)).toBeCloseTo(SPEC.freeRpm, 6);
  });

  it("turning the other way passes through zero, without a jump of the angle", () => {
    let s = run(STILL_SHAFT, CW, 2000);
    let lowest = Infinity;
    for (let i = 0; i < 1000; i++) {
      const next = stepMotor(s, CCW, 1, 0);
      expect(Math.abs(next.angleRad - s.angleRad)).toBeLessThan((SPEC.freeRpm * 2 * Math.PI) / 60_000 + 1e-9);
      expect(next.rpm).toBeLessThan(s.rpm);
      lowest = Math.min(lowest, Math.abs(next.rpm));
      s = next;
    }
    expect(lowest).toBeLessThan(3);
    expect(s.rpm).toBeLessThan(-SPEC.freeRpm * 0.99);
  });

  it("the brake stops it sooner, and in fewer turns, than letting it coast", () => {
    const top = run(STILL_SHAFT, CW, 3000);
    const brake = run(top, drive(1, 1), 200);
    const coast = run(top, drive(0, 0), 200);
    expect(brake.rpm).toBeLessThan(coast.rpm / 10);
    expect(run(top, drive(1, 1), 5000).angleRad).toBeLessThan(run(top, drive(0, 0), 5000).angleRad);
  });

  it("the load takes speed off and puts current on; held, it does not turn", () => {
    const at = (load: number) => run(STILL_SHAFT, CW, 5000, load);
    expect(at(0.5).rpm).toBeCloseTo(SPEC.freeRpm / 2, 4);
    expect(at(0.5).currentMa).toBeGreaterThan(at(0).currentMa);
    expect(at(1).rpm).toBe(0);
    expect(at(1).currentMa).toBeCloseTo(SPEC.stallMa, 6);
    // Starting takes more than running.
    expect(run(STILL_SHAFT, CW, 1).currentMa).toBeGreaterThan(at(0).currentMa * 3);
  });

  it("a track gives the same speed whatever the frame rate, and when an instant is gone back to", () => {
    const target = (t: number) => (t < 1000 ? CW : t < 2000 ? drive(1, 1) : CCW);
    const at = (fps: number, until: number) => {
      const track = new MotorTrack(target);
      let s = STILL_SHAFT;
      for (let t = 0; t <= until + 1e-9; t += 1000 / fps) s = track.at(t);
      return s;
    };
    expect(at(60, 2200).rpm).toBeCloseTo(at(10, 2200).rpm, 6);
    const track = new MotorTrack(target);
    track.at(900);
    const first = track.at(2200).rpm;
    track.at(5000);
    expect(track.at(2200).rpm).toBeCloseTo(first, 6);
  });
});

describe("STBY (TB6612FNG, 200 kΩ pull-down, page 2)", () => {
  it("wired but not driven is low: standby; not wired at all counts as tied high", () => {
    const pins = { in1: digital(1), in2: digital(0), pwm: pwm(1) };
    expect(motorFromPins({ ...pins, stby: "floating" }).mode).toBe("standby");
    expect(motorFromPins(pins).mode).toBe("cw");
  });
});
