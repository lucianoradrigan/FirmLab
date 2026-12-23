import { describe, expect, it } from "vitest";
import { byteUs, EIGHT_N_ONE, formatName, frameLevels, sameLine, trace, transmit, UART_FIFO, type UartEnd, UartFifo, type UartFormat } from "./uart-line.ts";

const ALL = Uint8Array.from({ length: 256 }, (_, i) => i);
const end = (baud: number, over: Partial<UartFormat> = {}, more: Partial<UartEnd> = {}): UartEnd => ({ format: { ...EIGHT_N_ONE(baud), ...over }, oversampling: 16, fifo: 3, ...more });
const run = (bytes: Uint8Array, tx: UartEnd, rx: UartEnd, startUs = 123.4) => transmit(bytes, tx, rx, { startUs });
const ok = (bytes: Uint8Array, got: ReturnType<typeof run>) => got.length === bytes.length && got.every((b, i) => b.value === bytes[i] && b.errors.length === 0);

describe("the UART line", () => {
  it("8N1 with equal clocks: the 256 values arrive, on time, wherever the receiver's clock stands", () => {
    for (const oversampling of [16, 8] as const)
      for (let phase = 0; phase < 20; phase++) {
        const got = run(ALL, end(9600), end(9600, {}, { oversampling }), 1000 + phase * 3.7);
        expect(ok(ALL, got), `${oversampling} ${phase}`).toBe(true);
      }
    const [first] = run(Uint8Array.of(0x41), end(9600), end(9600), 0);
    // The stop bit is judged past its middle: 9.5 to 9.8 bits after the start.
    expect((first?.atUs ?? 0) / (byteUs(end(9600)) / 10)).toBeGreaterThan(9.5);
    expect((first?.atUs ?? 0) / (byteUs(end(9600)) / 10)).toBeLessThan(9.8);
  });

  it("carries every format both ways", () => {
    for (const parity of ["none", "even", "odd"] as const)
      for (const dataBits of [7, 8] as const)
        for (const stopBits of [1, 2] as const) {
          const bytes = ALL.filter((b) => b < 1 << dataBits);
          const e = end(38400, { parity, dataBits, stopBits });
          expect(ok(bytes, run(bytes, e, e)), formatName(e.format)).toBe(true);
        }
    expect(frameLevels(0x41, { baud: 1, dataBits: 7, parity: "even", stopBits: 1 })).toEqual([0, 1, 0, 0, 0, 0, 0, 1, 0, 1]);
  });

  it("holds up to ±4.5 % of clock error in back-to-back frames, and breaks from ±6 %", () => {
    // DS40002061B, table 20-2: +4.58 / −4.54 % in all, for 8 data bits at 16 samples per bit.
    const failsAt = (sign: 1 | -1) => {
      for (let e = 0; e <= 100; e++) {
        const off = (sign * e) / 1000;
        for (let phase = 0; phase < 8; phase++) if (!ok(ALL, run(ALL, end(9600 * (1 + off)), end(9600), 500 + phase * 1.63))) return off;
      }
      return Infinity * sign;
    };
    const fast = failsAt(1);
    const slow = failsAt(-1);
    // Where it does fail (the receiver's clock at the worst of 8 phases), for docs/fidelidad.md.
    expect([fast, slow]).toEqual([0.046, -0.053]);
    expect(fast).toBeGreaterThan(0.045);
    expect(slow).toBeLessThan(-0.045);
    expect(fast).toBeLessThanOrEqual(0.06);
    expect(slow).toBeGreaterThanOrEqual(-0.06);
    for (const off of [0.06, 0.07, -0.06, -0.07]) expect(ok(ALL, run(ALL, end(9600 * (1 + off)), end(9600))), String(off)).toBe(false);
  });

  it("the Uno's real 117 647 baud against an exact 115 200 (+2.1 %): no errors", () => {
    expect(ok(ALL, run(ALL, end(117_647), end(115_200)))).toBe(true);
    expect(ok(ALL, run(ALL, end(115_200), end(117_647, {}, { oversampling: 8 })))).toBe(true);
    expect(sameLine(EIGHT_N_ONE(117_647), EIGHT_N_ONE(115_200))).toBe(true);
  });

  it("sent at 9600 and read at 115 200: framing errors and other bytes, by the samples alone", () => {
    const text = new TextEncoder().encode("Hola, mundo");
    const got = run(text, end(9600), end(115_200));
    expect(got.some((b) => b.errors.includes("framing"))).toBe(true);
    expect(got.length).not.toBe(text.length);
    expect(new TextDecoder().decode(Uint8Array.from(got, (b) => b.value))).not.toContain("Hola");
    const other = run(text, end(115_200), end(9600));
    expect(other.length).toBeLessThan(text.length);
    expect(sameLine(EIGHT_N_ONE(9600), EIGHT_N_ONE(115_200))).toBe(false);
  });

  it("8E1 read as 8O1: a parity error in every byte", () => {
    const got = run(ALL, end(9600, { parity: "even" }), end(9600, { parity: "odd" }));
    expect(got).toHaveLength(256);
    expect(got.every((b, i) => b.value === i && b.errors.length === 1 && b.errors[0] === "parity")).toBe(true);
  });

  it("a line held low is a break, once, until it rises", () => {
    // 0x00 at a tenth of the speed: nine bits low last ninety of the receiver's.
    const got = run(Uint8Array.of(0), end(960), end(9600));
    expect(got).toHaveLength(1);
    expect(got[0]?.errors).toEqual(["framing", "break"]);
  });

  it("a break after the bytes comes once, and leaves them alone", () => {
    const got = transmit(Uint8Array.of(0x41, 0x42), end(9600), end(9600), { startUs: 0, breakBits: 20 });
    expect(got.map((b) => [b.value, ...b.errors])).toEqual([[0x41], [0x42], [0, "framing", "break"]]);
  });

  it("a burst longer than the FIFO, unread, loses exactly what does not fit", () => {
    for (const [chip, size] of Object.entries(UART_FIFO)) {
      const fifo = new UartFifo(size);
      const got = run(new Uint8Array(size + 40).fill(0x55), end(115_200), end(115_200));
      for (const b of got) fifo.push(b);
      expect(fifo.overruns, chip).toBe(40);
      expect(fifo.length, chip).toBe(size);
    }
    const fifo = new UartFifo(1);
    const [a, b, c] = run(Uint8Array.of(1, 2, 3), end(9600), end(9600));
    if (!a || !b || !c) throw new Error("three bytes");
    fifo.push(a);
    fifo.push(b);
    expect(fifo.read()?.errors).toEqual([]);
    fifo.push(c);
    expect(fifo.read()).toMatchObject({ value: 3, errors: ["overrun"] });
  });

  it("the same seed gives the same run; another one, another", () => {
    const go = (seed: number) => transmit(ALL, end(9600), end(9600), { startUs: 0, jitterNs: 45_000, seed });
    expect(go(7)).toEqual(go(7));
    expect(go(7)).not.toEqual(go(8));
    // A little jitter does nothing: the majority of three samples in the middle of the bit.
    expect(ok(ALL, transmit(ALL, end(9600), end(9600), { startUs: 0, jitterNs: 5000, seed: 3 }))).toBe(true);
  });

  it("shows the edges and the samples it voted with, three per bit", () => {
    const t = trace(Uint8Array.of(0x55), end(9600), end(9600), { startUs: 0 });
    expect(t.edges).toHaveLength(10);
    expect(t.samples).toHaveLength(30);
    expect(t.samples.filter((s) => s.bit === 1).every((s) => s.level === 1)).toBe(true);
  });
});
