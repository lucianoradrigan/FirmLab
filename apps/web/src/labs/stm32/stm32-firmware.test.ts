import { createBehavioralAdapter } from "@embedded-ia/sim-core/behavioral";
import { describe, expect, it } from "vitest";
import { compare, configProblem, DUTIES, pwmFirmware, pwmHz } from "./pwm-firmware";
import { byteMs, RING, uartFirmware, used } from "./uart-firmware";

describe("ST-21 PWM", () => {
  const lab = { clockHz: 170e6, psc: 169, arr: 999, pin: "PA6" };

  it("gives the handbook's numbers: 170 MHz, PSC 169, ARR 999 → 1 kHz", () => {
    expect(pwmHz(lab)).toBe(1000);
    expect(DUTIES.map((d) => compare(lab.arr, d))).toEqual([250, 500, 750]);
  });

  it("steps the duty 25 → 50 → 75 % once per second, on the pin TIM3_CH1 is routed to", async () => {
    const sim = createBehavioralAdapter(pwmFirmware({ ...lab, pin: "PB4" }));
    await sim.load({ kind: "behavioral" });
    const duties: number[] = [];
    sim.onPin((e) => {
      if (e.state.kind === "pwm") duties.push(e.state.duty);
    });
    for (let i = 0; i < 40; i++) sim.step(100);
    expect(duties).toEqual([0.5, 0.75, 0.25, 0.5]);
    expect(sim.pins().get("PB4")).toEqual({ kind: "pwm", hz: 1000, duty: 0.5 });
  });

  it("rejects what a 16-bit timer cannot hold", () => {
    expect(configProblem({ ...lab, psc: 70_000 })).toBe("psc");
    expect(configProblem({ ...lab, arr: 0 })).toBe("arr");
    expect(configProblem({ ...lab, arr: 1.5 })).toBe("arr");
    expect(() => pwmFirmware({ ...lab, psc: -1 })).toThrow(/psc/);
  });
});

describe("ST-26 UART ring buffer", () => {
  const baud = 115_200;

  it("echoes every byte when the main loop keeps up", async () => {
    const sim = createBehavioralAdapter(uartFirmware({ baud, workMs: 0 }));
    let echo = "";
    sim.onSerial((c) => (echo += c.text));
    await sim.load({ kind: "behavioral" });
    sim.writeSerial("hello\r\n");
    for (let i = 0; i < 10; i++) sim.step(1);
    expect(echo).toBe("hello\r\n");
    const s = sim.state();
    expect([s.received, s.echoed, s.dropped, used(s)]).toEqual([7, 7, 0, 0]);
  });

  it("drops what does not fit once a slow consumer lets 127 bytes pile up", async () => {
    const sim = createBehavioralAdapter(uartFirmware({ baud, workMs: 1 }));
    await sim.load({ kind: "behavioral" });
    sim.writeSerial("x".repeat(400));
    sim.step(400 * byteMs(baud) + 0.01);
    const s = sim.state();
    expect(s.received).toBe(400);
    // About one byte is echoed per 1.09 ms while 400 arrive in 34.7 ms: the ring fills.
    expect(used(s)).toBe(RING - 1);
    expect(s.dropped).toBe(400 - (RING - 1) - s.echoed);
    expect(s.dropped).toBeGreaterThan(200);
  });

  it("delivers bytes at the line rate, not all at once", async () => {
    const sim = createBehavioralAdapter(uartFirmware({ baud, workMs: 0 }));
    await sim.load({ kind: "behavioral" });
    sim.writeSerial("abcdefghij");
    sim.step(byteMs(baud) * 3 + 0.001);
    expect(sim.state().received).toBe(3);
  });
});
