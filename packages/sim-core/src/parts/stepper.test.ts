import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { continuousServoFromPin, createDevice, halfStepsPerTurn, MotorTrack, CONTINUOUS_SERVO, pullOf, rgbFromPins, StepperRotor, stepperDegrees, stepperRpm } from "./index.ts";

const HALF = [0b0001, 0b0011, 0b0010, 0b0110, 0b0100, 0b1100, 0b1000, 0b1001];
const ONE = [0b0001, 0b0010, 0b0100, 0b1000];
const TWO = [0b0011, 0b0110, 0b1100, 0b1001];

/** `n` changes along a sequence, `ms` apart, from where `phase` is. */
function drive(rotor: StepperRotor, seq: readonly number[], n: number, ms: number, from = { t: 0, phase: 0 }): { t: number; phase: number } {
  let { t, phase } = from;
  for (let i = 0; i < Math.abs(n); i++) {
    t += ms;
    phase = (phase + (n > 0 ? 1 : seq.length - 1)) % seq.length;
    rotor.set(seq[phase]!, t);
  }
  return { t, phase };
}
const started = (seq: readonly number[]) => {
  const r = new StepperRotor();
  r.set(seq[0]!, 0);
  return r;
};

describe("the 28BYJ-48 (T2b.4)", () => {
  it("4096 half steps are a turn of an ideal gearbox, and 361.8° of the real one", () => {
    expect(stepperDegrees(4096, "ideal")).toBeCloseTo(360, 9);
    expect(Math.abs(stepperDegrees(4096, "real") - 361.8)).toBeLessThan(0.1);
    expect(Math.round(halfStepsPerTurn("real"))).toBe(4076);
  });

  it("half steps, one coil and two coils: the last two go two half steps at a time", () => {
    for (const [seq, each] of [
      [HALF, 1],
      [ONE, 2],
      [TWO, 2],
    ] as const) {
      const r = started(seq);
      const end = drive(r, seq, 400, 3);
      expect(r.at(end.t)).toMatchObject({ half: 400 * each, lost: 0, problem: "" });
      // the same sequence backwards comes back to where it was
      const back = drive(r, seq, -400, 3, end);
      expect(r.at(back.t)).toMatchObject({ half: 0, lost: 0, problem: "" });
    }
  });

  it("facing coils cancel out, and a sequence out of order shakes without going anywhere", () => {
    expect(pullOf(0b0101)).toBeNull();
    expect(pullOf(0b1010)).toBeNull();
    expect(pullOf(0b0111)).toBe(2);
    // Stepper(steps, IN1, IN2, IN3, IN4), the wiring everyone tries first: 1010 drives A and C.
    const wrong = [0b0101, 0b0110, 0b1010, 0b1001];
    const r = started(wrong);
    const end = drive(r, wrong, 400, 3);
    expect(Math.abs(r.at(end.t).half)).toBeLessThanOrEqual(8);
    expect(r.at(end.t).problem).toBe("order");
  });

  it("faster than it follows, it loses steps; slower again, it goes on from where it stayed", () => {
    const r = started(HALF);
    const fast = drive(r, HALF, 800, 0.4);
    expect(r.at(fast.t)).toMatchObject({ problem: "fast" });
    const lost = r.at(fast.t).lost;
    expect(lost).toBeGreaterThan(700);
    const slow = drive(r, HALF, 100, 2, fast);
    expect(r.at(slow.t).problem).toBe("");
    // The rotor falls into the nearest place that fits: what is missing is whole rounds of its coils.
    expect(Math.abs(r.at(slow.t).lost - lost)).toBeLessThanOrEqual(8);
    expect(r.at(slow.t).lost % 8).toBe(0);
  });

  it("without current it stays where it is, and its speed is said only while it turns", () => {
    const r = started(HALF);
    const end = drive(r, HALF, 200, 1);
    expect(r.at(end.t).rate).toBe(1000);
    expect(stepperRpm(1000, "ideal")).toBeCloseTo(14.65, 2);
    r.set(0, end.t + 1);
    expect(r.at(end.t + 500)).toMatchObject({ half: 200, rate: 0, coils: 0 });
  });
});

const boot = (file: string) => {
  const serial: number[] = [];
  const hex = readFileSync(new URL(`../../fixtures/${file}.hex`, import.meta.url), "utf8");
  const machine = new AvrMachine(parseIntelHex(hex), { serial: (b) => serial.push(b), pin: () => {} });
  return { machine, text: () => String.fromCharCode(...serial), run: (ms: number) => machine.run((ms * CLOCK_HZ) / 1000) };
};
const D8_D11 = { IN1: "PB0", IN2: "PB1", IN3: "PB2", IN4: "PB3" };

describe("the 28BYJ-48 driven by real firmware on the Uno (T2b.4)", { timeout: 60_000 }, () => {
  it("the part's example: half a turn and back, without losing a step", () => {
    const uno = boot("parts/stepper-28byj48");
    const motor = createDevice("stepper", D8_D11, uno.machine.pinIo())!;
    uno.run(2700);
    expect(uno.text()).toContain("medio giro: adelante");
    const out = motor.poll()!;
    // The first pattern written is where the count starts.
    expect(Math.abs(Number(out["half"]) - 2038)).toBeLessThanOrEqual(1);
    expect(out).toMatchObject({ lost: 0, problem: "" });
    uno.run(3000);
    expect(uno.text()).toContain("medio giro: atras");
    expect(Math.abs(Number(motor.poll()!["half"]))).toBeLessThanOrEqual(1);
  });

  it("without its supply the coils pull nowhere, whatever the pins say", () => {
    const uno = boot("parts/stepper-28byj48");
    const motor = createDevice("stepper", D8_D11, uno.machine.pinIo())!;
    motor.input({ power: 0 });
    uno.run(1000);
    expect(motor.poll()).toMatchObject({ half: 0, coils: 0 });
    motor.input({ power: 1 });
    uno.run(200);
    expect(Number(motor.poll()!["half"])).toBeGreaterThan(100);
  });

  it("with a pin missing there is no device", () => {
    const uno = boot("parts/stepper-28byj48");
    expect(createDevice("stepper", { IN1: "PB0" }, uno.machine.pinIo())).toBeNull();
  });
});

describe("the RGB LED (T2b.5)", () => {
  const pwm = (duty: number) => ({ kind: "pwm", hz: 490, duty }) as const;
  const low = { kind: "digital", level: 0 } as const;

  it("mixes its three channels; with a common anode the same program shows the opposite", () => {
    const pins = { R: pwm(1), G: pwm(0.2), B: low };
    expect(rgbFromPins(pins)).toEqual({ r: 255, g: 51, b: 0 });
    expect(rgbFromPins(pins, "anode")).toEqual({ r: 0, g: 204, b: 255 });
  });

  it("a pin nobody drives lights nothing, with either", () => {
    expect(rgbFromPins({}, "anode")).toEqual({ r: 0, g: 0, b: 0 });
  });
});

describe("the continuous servo (T2b.6)", () => {
  const pulse = (us: number) => ({ kind: "pwm", hz: 50, duty: us / 20_000 }) as const;

  it("1.5 ms is still, and the further from it the faster, to each side", () => {
    expect(continuousServoFromPin(pulse(1500)).motor).toMatchObject({ mode: "stop", rpm: 0 });
    expect(continuousServoFromPin(pulse(1540)).motor.rpm).toBe(0);
    expect(continuousServoFromPin(pulse(700)).motor).toMatchObject({ mode: "cw", rpm: 110 });
    expect(continuousServoFromPin(pulse(2300)).motor).toMatchObject({ mode: "ccw", rpm: -110 });
    expect(continuousServoFromPin(pulse(1100)).motor.rpm).toBe(55);
  });

  it("without a servo's pulse it does not turn, and says why", () => {
    expect(continuousServoFromPin({ kind: "digital", level: 1 })).toMatchObject({ warning: "not-pwm", motor: { rpm: 0 } });
    expect(continuousServoFromPin(undefined).warning).toBe("no-signal");
  });

  it("its shaft speeds up as a motor's does", () => {
    const track = new MotorTrack(() => continuousServoFromPin(pulse(700)).motor, CONTINUOUS_SERVO);
    expect(track.at(80).rpm).toBeCloseTo(110 * (1 - Math.exp(-1)), 0);
    expect(track.at(1000).rpm).toBeCloseTo(110, 1);
  });
});
