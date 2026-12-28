import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Mpu6050 } from "../sensors/models.ts";
import type { PinState } from "../types.ts";
import { parseIntelHex } from "./hex.ts";
import { AvrMachine, CLOCK_HZ } from "./machine.ts";

// What each power program leaves on when it hangs: its own firmware with a loop that never ends, started by an H on
// the monitor (tools/lab-kits/hangs.sh). The watchdog restarts the Uno and the program takes its output in hand again.
const FOLDER = process.env["HANGS"] ?? new URL("../../fixtures/hangs", import.meta.url).pathname;
const MS = CLOCK_HZ / 1000;
/** Many: one that the program's own orders read does not hang it. */
const HANG = "H".repeat(40);
/** Its output is doing something: on, or a PWM that is not at zero. */
const on = (s: PinState | undefined): boolean => s?.kind === "digital" ? s.level === 1 : s?.kind === "pwm" && s.duty > 0;

interface Case {
  readonly lab: string;
  readonly out: string;
  /** What it is told to do, before it hangs. */
  readonly say?: string;
  readonly volts?: number;
  /** What happens while it is hung: a program that runs turns the output off. */
  readonly then?: (m: AvrMachine) => void;
  readonly what: string;
}
const CASES: readonly Case[] = [
  { lab: "SYS-01", out: "PB1", volts: 2.6, then: (m) => m.setInput("PC0", 1.9), what: "the motor of an empty pack" },
  { lab: "SYS-05", out: "PD5", then: (m) => m.setInput("PD3", 0), what: "an actuator at its limit switch" },
  { lab: "SYS-06", out: "PB0", volts: 1.25, then: (m) => m.setInput("PC0", 4.9), what: "a hot heater" },
  { lab: "SYS-09", out: "PB1", say: "recto 2000\n", what: "a robot on its way" },
];

function hang(c: Case) {
  let text = "";
  const m = new AvrMachine(parseIntelHex(readFileSync(`${FOLDER}/${c.lab}.hex`, "utf8")), { serial: (b) => (text += String.fromCharCode(b)), pin: () => undefined });
  const send = (s: string) => m.writeSerial(new TextEncoder().encode(s));
  if (c.volts !== undefined) m.setInput("PC0", c.volts);
  if (c.lab === "SYS-13") m.attachI2c(new Mpu6050());
  m.run(600 * MS);
  if (c.say) send(c.say);
  m.run(300 * MS);
  return { m, send, text: () => text };
}

describe("a power program that hangs", () => {
  it.each(CASES)("$lab: turns off $what", (c) => {
    const { m, send, text } = hang(c);
    for (let i = 0; i < 40 && !on(m.pins().get(c.out)); i++) m.run(50 * MS);
    expect(on(m.pins().get(c.out)), "on before it hangs").toBe(true);
    const before = text().length;
    send(HANG);
    c.then?.(m);
    m.run(2500 * MS);
    expect(on(m.pins().get(c.out)), text().slice(before)).toBe(false);
    expect(text().slice(before)).toContain(c.lab);
  });
  it("SYS-04: the coil goes back to its cycle instead of staying on", () => {
    const { m, send, text } = hang({ lab: "SYS-04", out: "PD6", what: "" });
    for (let i = 0; i < 40 && !on(m.pins().get("PD6")); i++) m.run(50 * MS);
    send(HANG);
    let off = 0;
    for (let i = 0; i < 40; i++) {
      m.run(50 * MS);
      off += on(m.pins().get("PD6")) ? 0 : 1;
    }
    expect(off).toBeGreaterThan(10);
    expect(text().match(/SYS-04/g)).toHaveLength(2);
  });
  it("SYS-02: takes the motor in hand again, at the speed it starts with", () => {
    const { m, send, text } = hang({ lab: "SYS-02", out: "PB1", say: "sp 250\n", what: "" });
    expect(text()).toContain("pid: 250");
    const before = text().length;
    send(HANG);
    m.run(1000 * MS);
    expect(text().slice(before)).toMatch(/SYS-02[\s\S]*pid: 100/);
  });
  it("SYS-07: the ESC goes back to its minimum pulse", () => {
    const { m, send } = hang({ lab: "SYS-07", out: "PB1", what: "" });
    m.run(2500 * MS);
    send("gas 40\n");
    m.run(2500 * MS);
    const pulse = () => {
      const s = m.pins().get("PB1");
      return s?.kind === "pwm" ? (s.duty / s.hz) * 1e6 : 0;
    };
    expect(pulse()).toBeGreaterThan(1350);
    send(HANG);
    m.run(5500 * MS);
    expect(pulse()).toBeLessThan(1050);
  });
  it("SYS-13: starts again, with its motors stopped until someone holds it upright", () => {
    const { m, send, text } = hang({ lab: "SYS-13", out: "PB1", what: "" });
    m.run(2500 * MS);
    expect(text()).toContain("listo: suelta el robot");
    send(HANG);
    m.run(3000 * MS);
    expect(text().match(/SYS-13 sujeta/g)).toHaveLength(2);
    expect(on(m.pins().get("PB1"))).toBe(false);
  });

  // The ATmega328P's own rule, that avr8js leaves out: after a watchdog reset it stays on, at 16 ms, until the
  // program clears WDRF (avr-libc, wdt.h). The Uno R3's boot loader does it; a chip without one needs the program to.
  it("SYS-07: turns the watchdog off as it starts, or its two seconds of arming would never end", () => {
    const { m, send, text } = hang({ lab: "SYS-07", out: "PB1", what: "" });
    const cpu = m["cpu"];
    const MCUSR = 0x54;
    const WDTCSR = 0x60;
    const WDRF = 0x08;
    const WDE = 0x08;
    const write = cpu.writeHooks[WDTCSR]!;
    cpu.writeHooks[WDTCSR] = (v, old, addr, mask) => write((cpu.data[MCUSR] ?? 0) & WDRF && !(v & 0x10) ? v | WDE : v, old, addr, mask);
    let resets = 0;
    let justReset = false;
    const reset = cpu.reset.bind(cpu);
    cpu.reset = () => {
      reset();
      resets++;
      justReset = true;
    };
    const tick = cpu.tick.bind(cpu);
    cpu.tick = () => {
      tick();
      if (!justReset) return;
      justReset = false;
      write(0x10 | WDE, cpu.data[WDTCSR] ?? 0, WDTCSR, 0xff);
      write(WDE, cpu.data[WDTCSR] ?? 0, WDTCSR, 0xff);
    };
    m.run(2500 * MS);
    send(HANG);
    m.run(7000 * MS);
    expect(resets).toBe(1);
    expect(text().match(/listo para girar/g)).toHaveLength(2);
  });
});
