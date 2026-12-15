import type { I2cLogEntry } from "@firmlab/sim-core/protocol";
import { describe, expect, it } from "vitest";
import { appendI2cLog, describeI2cEntry, describeI2cLog, EMPTY_I2C_LOG, i2cLogAddresses, visibleI2cLog } from "./i2c-log";

const entry = (at: number, address: number, op: "write" | "read", reg: number | null, ack: boolean, bytes: number[]): I2cLogEntry => ({
  at,
  address,
  op,
  reg,
  ack,
  bytes,
});

describe("the I²C log (Etapa 18.6)", () => {
  it("keeps the newest rows and counts what fell off", () => {
    const batch = Array.from({ length: 8 }, (_, i) => entry(i, 0x76, "read", 0x1d, true, [i]));
    const state = appendI2cLog(appendI2cLog(EMPTY_I2C_LOG, batch.slice(0, 5), 2, 6), batch.slice(5), 0, 6);
    expect(state.entries.map((e) => e.at)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(state.dropped).toBe(4);
  });

  it("filters by device and shows the newest within the limit", () => {
    const all = [entry(1, 0x76, "write", 0x74, true, [0x74, 0x25]), entry(2, 0x68, "write", null, false, []), entry(3, 0x76, "read", 0x1d, true, [0x80])];
    expect(i2cLogAddresses(all)).toEqual([0x68, 0x76]);
    expect(visibleI2cLog(all, 0x76, 1).map((e) => e.at)).toEqual([3]);
    expect(visibleI2cLog(all, null, 10)).toHaveLength(3);
  });

  it("describes a row as text: time, address, R/W, register, ACK or NACK, data", () => {
    expect(describeI2cEntry(entry(12.34, 0x76, "write", 0x74, true, [0x74, 0x25]))).toBe("12.340 ms 0x76 W reg 0x74 ACK 25");
    expect(describeI2cEntry(entry(1.9, 0x68, "write", null, false, []))).toBe("1.900 ms 0x68 W NACK");
    expect(describeI2cEntry(entry(13, 0x76, "read", 0x1d, true, [0x80]))).toBe("13.000 ms 0x76 R reg 0x1D ACK 80");
  });

  it("gives the assistant the last rows and the NACK count, within its limit", () => {
    const many = Array.from({ length: 100 }, (_, i) => entry(i, 0x68, "write", null, i % 10 !== 0, []));
    const text = describeI2cLog(appendI2cLog(EMPTY_I2C_LOG, many), 24, 400);
    expect(text.startsWith("100 transactions, 10 NACK in the last 100.")).toBe(true);
    expect(text.length).toBeLessThanOrEqual(400);
    expect(text.split("\n").at(-1)).toBe("99.000 ms 0x68 W ACK");
    expect(describeI2cLog(EMPTY_I2C_LOG)).toBe("");
  });
});
