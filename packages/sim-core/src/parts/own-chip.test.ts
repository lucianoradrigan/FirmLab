import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseIntelHex } from "../avr/hex.ts";
import { AvrMachine, CLOCK_HZ } from "../avr/machine.ts";
import { I2cBus } from "../sensors/i2c.ts";
import { ClockIo } from "./clock-io.ts";
import { createDevice } from "./devices.ts";
import { CHIP_MAX_REGISTERS } from "./own-chip.ts";
import { CHIP_MAX_CHARS, type ChipProblem, chipFile, chipOptions, type ChipTable, readChip } from "./own-chip-table.ts";

// Línea P, P7.1: the student's own I²C chip: what the reader accepts and refuses, and how the chip behaves.

const TANK: ChipTable = {
  format: "firmlab-chip",
  version: 1,
  name: "Nivel de un estanque",
  address: "0x2A",
  registers: [
    { address: "0x00", name: "ID", reset: "0x5A" },
    { address: "0x01", name: "CTRL", access: "rw", mask: "0x03", reset: "0x01" },
    { address: "0x02", name: "LEVEL", bytes: 2, input: "level", lsb: 0.1 },
    { address: "0x04", name: "TEMP", bytes: 2, order: "lsb", signed: true, input: "celsius", lsb: 0.0625 },
    { address: "0x06", name: "LIMIT", bytes: 2, access: "rw", reset: "0x01F4" },
  ],
  inputs: [
    { id: "level", name: "Nivel", unit: "cm", min: 0, max: 200, start: 42.5 },
    { id: "celsius", name: "Temperatura", unit: "°C", min: -20, max: 60, start: 21.5 },
  ],
};
const text = (change: Partial<Record<keyof ChipTable, unknown>> = {}) => JSON.stringify({ ...TANK, ...change });
const problems = (t: string): readonly ChipProblem[] => {
  const r = readChip(t);
  return r.ok ? [] : r.problems;
};
const codes = (registers: unknown[], more: Partial<Record<keyof ChipTable, unknown>> = {}) => problems(text({ registers, ...more })).map((p) => p.code);

function onABus(table: ChipTable = TANK) {
  const bus = new I2cBus();
  const io = new ClockIo();
  io.attach = (d) => bus.attach(d);
  const chip = createDevice("own-chip", {}, io, chipOptions(table));
  if (!chip) throw new Error("no chip");
  const at = Number(table.address);
  return {
    chip,
    write(...bytes: number[]) {
      const ack = bus.connect(at, true);
      for (const b of bytes) bus.write(b);
      bus.stop();
      return ack;
    },
    read(reg: number, n: number) {
      bus.connect(at, true);
      bus.write(reg);
      bus.connect(at, false);
      const out = Array.from({ length: n }, () => bus.read());
      bus.stop();
      return out;
    },
  };
}

describe("reading a chip's table", () => {
  it("round-trips a good one", () => {
    expect(readChip(chipFile(TANK))).toEqual({ ok: true, table: TANK });
  });
  it("refuses what is too long before reading it, what is not JSON, and a later version", () => {
    expect(problems(" ".repeat(CHIP_MAX_CHARS + 1))).toEqual([{ code: "tooLong" }]);
    expect(problems("{")).toEqual([{ code: "notJson" }]);
    expect(problems(text({ version: 2 }))).toEqual([{ code: "newerVersion" }]);
  });
  it("says where its shape is wrong, and takes nothing it does not know", () => {
    expect(problems(text({ address: "42" }))).toEqual([{ code: "shape", at: "address" }]);
    expect(codes([{ address: "0x00", name: "id" }])).toEqual(["shape"]);
    expect(problems(text({ registers: [{ address: "0x00", name: "ID", onRead: "alert(1)" }] }))).toEqual([{ code: "shape", at: "registers › 0 › onRead" }]);
    expect(problems('{"__proto__":{"x":1}}')[0]?.code).toBe("shape");
    for (const name of ["a\nb", "a\\", "a\u2028b"]) expect(problems(text({ name })), JSON.stringify(name)).toEqual([{ code: "shape", at: "name" }]);
    const many = Array.from({ length: CHIP_MAX_REGISTERS + 1 }, (_, i) => ({ address: `0x${i.toString(16)}`, name: `R${i}` }));
    expect(codes(many)).toEqual(["shape"]);
    expect(codes(many.slice(1))).toEqual([]);
  });
  it("fits in a message to the emulator, however large the table (8 KB, apps/runner)", () => {
    const registers = Array.from({ length: CHIP_MAX_REGISTERS }, (_, i) => ({ address: `0x${(i * 2).toString(16)}`, name: `R${i}`, bytes: 2 as const, order: "lsb" as const, signed: true, reset: "0xFFFF", mask: "0xFFFF", input: "celsius", lsb: 0.123456789012345, offset: -0.123456789012345 }));
    const r = readChip(text({ registers }));
    expect(r.ok && JSON.stringify(chipOptions(r.table)).length).toBeLessThan(8 * 1024 - 300);
  });
  it("says what makes no sense", () => {
    expect(problems(text({ address: "0x78" }))).toEqual([{ code: "address", at: "0x78" }]);
    expect(codes([{ address: "0x00", name: "A", bytes: 2 }, { address: "0x01", name: "B" }])).toEqual(["overlap"]);
    expect(codes([{ address: "0x00", name: "A" }, { address: "0x01", name: "A" }])).toEqual(["sameName"]);
    expect(codes([{ address: "0xFF", name: "A", bytes: 2 }])).toEqual(["past"]);
    expect(codes([{ address: "0x00", name: "A", reset: "0x100" }])).toEqual(["tooBig"]);
    expect(codes([{ address: "0x00", name: "A", input: "nada" }])).toEqual(["noInput"]);
    expect(codes([{ address: "0x00", name: "A", input: "level", lsb: 0 }])).toEqual(["lsb"]);
    // 200 cm in tenths does not fit in a byte, nor −20 °C without a sign.
    expect(codes([{ address: "0x00", name: "A", input: "level", lsb: 0.1 }])).toEqual(["range"]);
    expect(codes([{ address: "0x00", name: "A", input: "celsius" }])).toEqual(["range"]);
    expect(codes([{ address: "0x00", name: "A" }], { inputs: [{ id: "x", name: "x", min: 5, max: 1, start: 2 }] })).toEqual(["inputRange"]);
  });
});

describe("the chip on the bus", () => {
  it("gives its registers, in its order of bytes, and follows its sliders", () => {
    const b = onABus();
    expect(b.read(0x00, 1)).toEqual([0x5a]);
    expect(b.read(0x02, 2)).toEqual([0x01, 0xa9]); // 425 tenths
    expect(b.read(0x04, 2)).toEqual([0x58, 0x01]); // 344 × 0.0625 = 21.5
    b.chip.input({ in0: 100, in1: -10 });
    expect(b.read(0x02, 4)).toEqual([0x03, 0xe8, 0x60, 0xff]);
    expect(b.chip.poll()).toMatchObject({ values: [0x5a, 1, 1000, 0xff60, 500] });
  });
  it("lets a program change only what the table says, and counts the rest", () => {
    const b = onABus();
    expect(b.write(0x01, 0xfe)).toBe(true);
    expect(b.read(0x01, 1)).toEqual([0x02]);
    b.write(0x00, 0x00);
    b.write(0x02, 0xff);
    b.write(0x06, 0x12, 0x34);
    expect(b.read(0x00, 1)).toEqual([0x5a]);
    expect(b.read(0x02, 2)).toEqual([0x01, 0xa9]);
    b.read(0x40, 1);
    b.write(0x40, 1);
    expect(b.chip.poll()).toMatchObject({ values: [0x5a, 2, 425, 344, 0x1234], refused: 2, outside: 2, writes: 3 });
  });
  it("holds whatever numbers reach it (the message is not the table)", () => {
    const io = new ClockIo();
    io.attach = () => {};
    const chip = createDevice("own-chip", {}, io, { address: 42, registers: 1e9, r0a: 999, r0i: 0, r0l: 0, in0: 5 });
    chip?.input({ in0: Number.NaN, in99: 3 });
    expect((chip?.poll()?.["values"] as number[]).length).toBe(CHIP_MAX_REGISTERS);
  });
});

describe("the I²C explorer against the chip (avr8js)", () => {
  it("finds it, reads it and writes it from the monitor", () => {
    const out: number[] = [];
    const machine = new AvrMachine(parseIntelHex(readFileSync(new URL("../../fixtures/parts/i2c-explorer.hex", import.meta.url), "utf8")), { serial: (b) => out.push(b), pin: () => {} });
    createDevice("own-chip", {}, machine.pinIo(), chipOptions(TANK));
    const say = (line: string, ms = 60) => {
      out.length = 0;
      machine.writeSerial([...`${line}\n`].map((c) => c.charCodeAt(0)));
      machine.run((CLOCK_HZ / 1000) * ms);
      return String.fromCharCode(...out).trim();
    };
    machine.run(CLOCK_HZ / 2);
    expect(String.fromCharCode(...out)).toContain("contesta 0x2A");
    expect(say("r 2A 02 2")).toBe("02: 01 A9");
    expect(say("w 2A 01 02")).toBe("escrito");
    expect(say("r 2A 01")).toBe("01: 02");
    expect(say("r 2B 01")).toBe("error: el chip no contesta");
    expect(say("w 2A 01")).toContain("falta el valor");
    expect(say("hola")).toContain("error");
  });
});

describe("the program written from a table (avr8js)", () => {
  // apps/web/src/domain/parts/chip-program.ts writes it; chip-program.test.ts keeps the file its own.
  it("reads the example's chip and sets its limit", () => {
    const out: number[] = [];
    const machine = new AvrMachine(parseIntelHex(readFileSync(new URL("../../fixtures/parts/own-chip.hex", import.meta.url), "utf8")), { serial: (b) => out.push(b), pin: () => {} });
    const chip = createDevice("own-chip", {}, machine.pinIo(), { address: 0x2a, registers: 5, r0a: 0, r0v: 0x5a, r1a: 1, r1f: 1, r1m: 1, r1v: 1, r2a: 2, r2b: 2, r2i: 0, r2l: 0.1, r3a: 4, r3b: 2, r3f: 4, r3i: 1, r3l: 0.0625, r4a: 6, r4b: 2, r4f: 1, r4v: 1500, in0: 80, in1: -3.5 });
    machine.run(CLOCK_HZ / 2);
    expect(String.fromCharCode(...out).trim().split("\r\n")).toEqual(["ID: 5A", "CTRL: 1", "LEVEL: 80.0", "TEMP: -3.50", "LIMIT: 5DC"]);
    expect(chip?.poll()).toMatchObject({ refused: 0, outside: 0 });
  });
});
