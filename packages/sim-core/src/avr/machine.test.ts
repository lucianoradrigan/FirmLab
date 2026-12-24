import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PinState } from "../types.ts";
import { Mpu6050 } from "../sensors/models.ts";
import { parseIntelHex } from "./hex.ts";
import { AvrMachine, CLOCK_HZ } from "./machine.ts";

// The five Arduino Uno labs' real firmware (fixtures/uno, `make uno-fixtures`) on avr8js. Each test
// is the evidence for one peripheral's status in packs/boards/arduino-uno-r3/board.json.

const hex = (lab: string) => readFileSync(new URL(`../../fixtures/uno/${lab}.hex`, import.meta.url), "utf8");
const MS = CLOCK_HZ / 1000;

function boot(lab: string) {
  const serial: number[] = [];
  const pins: { name: string; state: PinState; at: number }[] = [];
  const machine = new AvrMachine(parseIntelHex(hex(lab)), {
    serial: (b) => serial.push(b),
    pin: (name, state, at) => pins.push({ name, state, at }),
  });
  const text = () => String.fromCharCode(...serial);
  return { machine, serial, pins, text, run: (ms: number) => machine.run(ms * MS) };
}

describe("Intel HEX", () => {
  it("reads a program and rejects a bad checksum", () => {
    const program = parseIntelHex(hex("UNO-01"));
    // The reset vector is a JMP (0x940C) to the C runtime.
    expect(program[0]).toBe(0x940c);
    expect(() => parseIntelHex(":0100000000FE\n:00000001FF")).toThrow(/checksum/);
    expect(() => parseIntelHex(":0100000000FF")).toThrow(/end-of-file/);
  });
});

describe("the ATmega328P on avr8js", () => {
  it("gpio: UNO-01 blinks the LED L (PB5) every 500 ms, and usart0 prints it", () => {
    const { pins, text, run } = boot("UNO-01");
    run(2100);
    const led = pins.filter((p) => p.name === "PB5");
    expect(led.map((p) => (p.state.kind === "digital" ? p.state.level : -1))).toEqual([1, 0, 1, 0, 1]);
    // Edges every 500 ms (within the 50 ms window the pins are reported in).
    const gaps = led.slice(1).map((p, i) => p.at - (led[i]?.at ?? 0));
    for (const gap of gaps) expect(Math.abs(gap - 500)).toBeLessThanOrEqual(50);
    expect(text()).toContain("UNO-01 blink: LED L on D13");
    expect(text()).toContain("LED on\r\nLED off");
  });

  it("usart0 receive: UNO-02 answers the commands typed in the monitor", () => {
    const { machine, text, run } = boot("UNO-02");
    run(50);
    machine.writeSerial(new TextEncoder().encode("on\nstatus\nfoo\n"));
    run(200);
    expect(text()).toContain("ok: LED on");
    expect(text()).toMatch(/LED on, uptime \d+ s/);
    expect(text()).toContain("unknown command: foo");
    expect(machine.pins().get("PB5")).toEqual({ kind: "digital", level: 1 });
  });

  it("timer-pwm: UNO-03 fades D9 (PB1, OC1A) at about 490 Hz", () => {
    const { pins, run } = boot("UNO-03");
    run(1500);
    const pwm = pins.filter((p) => p.name === "PB1" && p.state.kind === "pwm").map((p) => p.state);
    expect(pwm.length).toBeGreaterThan(10);
    for (const s of pwm) if (s.kind === "pwm") expect(s.hz).toBeGreaterThan(480), expect(s.hz).toBeLessThan(500);
    const duties = pwm.flatMap((s) => (s.kind === "pwm" ? [s.duty] : []));
    expect(Math.max(...duties)).toBeGreaterThan(0.8);
    expect(Math.min(...duties)).toBeLessThan(0.2);
  });

  it("gpio input: UNO-04 counts presses on D2 (PD2, pull-up) and toggles the LED", () => {
    const { machine, text, run } = boot("UNO-04");
    run(50);
    for (let i = 0; i < 3; i++) {
      machine.setInput("PD2", 0);
      run(60);
      machine.setInput("PD2", 1);
      run(60);
    }
    expect(text()).toContain("press 1\r\npress 2\r\npress 3");
    expect(machine.pins().get("PB5")).toEqual({ kind: "digital", level: 1 });
  });

  it("adc: UNO-05 reads the voltage set on A0 (PC0)", () => {
    const { machine, text, run } = boot("UNO-05");
    machine.setInput("PC0", 2.5);
    run(250);
    machine.setInput("PC0", 5);
    run(220);
    machine.setInput("PC0", 0);
    run(220);
    expect(text()).toMatch(/A0 = 51[12] -> 2\.50 V/);
    expect(text()).toContain("A0 = 1023 -> 5.00 V");
    expect(text()).toContain("A0 = 0 -> 0.00 V");
  });

  it("twi: a Wire sketch (fixtures TWI-MPU6050) reads the MPU-6050 model on SDA/SCL", () => {
    const { machine, text, run } = boot("TWI-MPU6050");
    const mpu = new Mpu6050();
    mpu.setAccel(0.5, -1, 1);
    machine.attachI2c(mpu);
    run(150);
    expect(text()).toContain("WHO_AM_I 0x68");
    // endTransmission() returns 0: the device acknowledged.
    expect(text()).toContain("wake 0");
    expect(mpu.asleep).toBe(false);
    expect(text()).toContain("accel 8192 -16384 16384");
    mpu.setAccel(0, 0, -1);
    run(120);
    expect(text()).toContain("accel 0 0 -16384");
  });

  // Línea T, T3.8: Wire leaves SCL at 100 kHz (TWBR 72, prescaler 1: 160 cycles a bit); 12 is 400 kHz.
  it("twi: a byte costs its 9 bits at the speed TWBR gives; in ideal times, nothing", () => {
    const TWBR = 0xb8;
    const byte = (twbr: number, mode: "real" | "ideal" = "real") => {
      const { machine, run } = boot("TWI-MPU6050");
      machine.setTimingMode(mode);
      let at: number[] = [];
      class Timed extends Mpu6050 {
        override read(): number {
          at.push(Math.round(machine.ms * 16_000));
          return super.read();
        }
      }
      machine.attachI2c(new Timed());
      run(50);
      const { data } = (machine as unknown as { cpu: { data: Uint8Array } }).cpu;
      expect(data[TWBR]).toBe(72);
      data[TWBR] = twbr;
      at = [];
      run(400);
      // From one byte to the next in a message; the shortest is the one no other interrupt cut.
      return Math.min(...at.slice(1).map((t, i) => t - (at[i] ?? 0)));
    };
    // What Wire's interrupt takes is in both, so the difference is only the wire's: 9 × (160 − 40).
    expect((byte(72) - byte(12)) / (9 * 120)).toBeCloseTo(1, 2);
    expect(byte(72)).toBeGreaterThan(9 * 160);
    expect(byte(72)).toBeLessThan(9 * 160 * 1.08);
    expect(byte(72, "ideal")).toBeLessThan(150);
  });

  it("twi: with no device on the bus the sketch reads no answer", () => {
    const { text, run } = boot("TWI-MPU6050");
    run(50);
    expect(text()).toContain("WHO_AM_I 0xFF");
    // 2: address sent, NACK received (Wire's endTransmission).
    expect(text()).toContain("wake 2");
  });

  // Etapa 18.9: fixtures SLEEP-WDT.
  it("sleep: idle wakes on Timer0, power-down stops it and the watchdog wakes the CPU", () => {
    const { machine, text, run } = boot("SLEEP-WDT");
    machine.attachI2c(new Mpu6050());
    run(3600);
    // 100 ms of idle measured by millis(); three ~1.024 s power-downs, during which millis() stands still.
    expect(text()).toMatch(/idle 10[0-2]\r\n/);
    const m = /wakes 3 millis (\d+)/.exec(text());
    expect(Number(m?.[1])).toBeLessThan(20);
    const power = machine.power.snapshot();
    const cpu = power.parts.find((p) => p.key === "cpu")?.states ?? {};
    expect(cpu["idle"]?.ms).toBeGreaterThan(95);
    expect(cpu["power-down"]?.ms).toBeGreaterThan(3000);
    expect(cpu["power-down"]?.ms).toBeLessThan(3150);
    expect(cpu["power-down"]?.entries).toBe(3);
    expect(cpu["active"]?.ms).toBeGreaterThan(100);
    const total = Object.values(cpu).reduce((sum, s) => sum + s.ms, 0);
    expect(Math.abs(total - power.at)).toBeLessThan(0.01);
    // The MPU-6050: asleep at power-up, awake for the first 100 ms, asleep again.
    const mpu = power.parts.find((p) => p.key === "i2c:0x68");
    expect(mpu?.model).toBe("mpu6050");
    expect(mpu?.states["acc-gyr"]?.ms).toBeGreaterThan(99);
    expect(mpu?.states["acc-gyr"]?.ms).toBeLessThan(110);
    expect(mpu?.states["sleep"]?.entries).toBe(2);
  });
});

// Línea T, T0.4 (D3): the smallest program with a pulse shorter than the 50 ms window. PB5 high,
// a 65 536-turn loop of 4 cycles (16.384 ms) and PB5 low, then it stays there.
const PULSE = [0x9a25, 0x9a2d, 0xe080, 0xe090, 0x9601, 0xf7f1, 0x982d, 0xcfff];

function bootWords(words: readonly number[]) {
  const program = new Uint16Array(0x4000);
  program.set(words);
  const pins: { name: string; state: PinState; at: number }[] = [];
  const machine = new AvrMachine(program, { serial: () => {}, pin: (name, state, at) => pins.push({ name, state, at }) });
  return { machine, pins, run: (ms: number) => machine.run(ms * MS) };
}

describe("pulses shorter than the report window (T0.4)", () => {
  it("a single 16.384 ms pulse arrives as its two edges, each with its own time", () => {
    const { pins, run } = bootWords(PULSE);
    run(200);
    const led = pins.filter((p) => p.name === "PB5");
    expect(led.map((p) => p.state)).toEqual([
      { kind: "digital", level: 1 },
      { kind: "digital", level: 0 },
    ]);
    const width = (led[1]?.at ?? 0) - (led[0]?.at ?? 0);
    expect(Math.abs(width - 16.384)).toBeLessThan(0.1);
    expect(led[0]?.at).toBeLessThan(0.1);
  });

  it("the pulse keeps its width wherever it falls, even across two windows", () => {
    // `n` 16.384 ms waits before the pulse: at 3 it starts at 49.2 ms and ends in the next window.
    for (const n of [0, 1, 2, 3, 4]) {
      const wait = [0x9601, 0xf7f1];
      const { pins, run } = bootWords([0x9a25, 0xe080, 0xe090, ...Array.from({ length: n }, () => wait).flat(), 0x9a2d, ...wait, 0x982d, 0xcfff]);
      run(300);
      const led = pins.filter((p) => p.name === "PB5");
      const up = led.findIndex((p) => p.state.kind === "digital" && p.state.level === 1);
      expect(up, `${n} waits`).toBeGreaterThanOrEqual(0);
      expect(led[up + 1]?.state).toEqual({ kind: "digital", level: 0 });
      expect(Math.abs((led[up + 1]?.at ?? 0) - (led[up]?.at ?? 0) - 16.384), `${n} waits`).toBeLessThan(0.1);
      expect(Math.abs((led[up]?.at ?? 0) - n * 16.384), `${n} waits`).toBeLessThan(0.1);
    }
  });

  // One lab each: the three together ran out of one time limit on a busy computer (C2.2).
  it.each(["UNO-01", "UNO-03", "COL-07"])("at most two more events per pin and window, and a PWM is still reported once: %s", (lab) => {
    const { pins, run } = boot(lab);
    run(1500);
    const perWindow = new Map<string, { pwm: number; digital: number }>();
    for (const p of pins) {
      const key = `${p.name}|${Math.ceil(p.at / 50 - 1e-9)}`;
      const c = perWindow.get(key) ?? { pwm: 0, digital: 0 };
      if (p.state.kind === "pwm") c.pwm++;
      else c.digital++;
      perWindow.set(key, c);
    }
    for (const [key, c] of perWindow) {
      expect(c.pwm + c.digital, `${lab} ${key}`).toBeLessThanOrEqual(3);
      if (c.pwm) expect(c, `${lab} ${key}`).toEqual({ pwm: 1, digital: 0 });
    }
    // Each pin's events in order of time.
    const last = new Map<string, number>();
    for (const p of pins) {
      expect(p.at, `${lab} ${p.name}`).toBeGreaterThanOrEqual(last.get(p.name) ?? 0);
      last.set(p.name, p.at);
    }
  });
});
