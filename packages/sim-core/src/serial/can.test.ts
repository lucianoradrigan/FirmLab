import { describe, expect, it } from "vitest";
import { can, canCrc, canFrame, type CanSetup } from "./can.ts";

const NODES = [{ id: 0x120, data: [0x01, 0x2c] }, { id: 0x080, data: [0x00, 0x01] }, { id: 0x300, data: [0x55, 0xaa] }];
const run = (over: Partial<CanSetup> = {}) => can({ nodes: NODES, bitrate: 500_000, fault: "none", ...over });

describe("a frame of classical CAN", () => {
  it("has its fields, and never six equal bits before its end", () => {
    for (const id of [0, 0x7ff, 0x123]) {
      const f = canFrame({ id, data: [0, 0xff] });
      const plain = f.filter((b) => !b.stuff);
      // SOF, 11 + RTR, 6, 16, 15 + delimiter, 2 and 7
      expect(plain).toHaveLength(1 + 12 + 6 + 16 + 16 + 2 + 7);
      const levels = f.filter((b) => b.field !== "ack" && b.field !== "end").slice(0, -1).map((b) => b.level).join("");
      expect(levels).not.toMatch(/0{6}|1{6}/);
    }
  });
  it("its CRC, run over itself, leaves 0", () => {
    const bits = canFrame({ id: 0x123, data: [1, 2] }).filter((b) => !b.stuff).slice(0, 1 + 12 + 6 + 16 + 15).map((b) => b.level);
    expect(canCrc(bits)).toBe(0);
    expect(canCrc(bits.map((b, i) => (i === 20 ? ((1 - b) as 0 | 1) : b)))).not.toBe(0);
  });
});

describe("the bus", () => {
  it("lets the lowest identifier through whole, and the others try again", () => {
    const r = run();
    expect(r.delivered).toEqual([1, 0, 2]);
    expect(r.attempts).toHaveLength(3);
    const first = r.attempts[0];
    expect(first?.winners).toEqual([1]);
    expect(first?.lost.map((l) => l.node).sort()).toEqual([0, 2]);
    // The winner's frame is what travelled: the arbitration destroys nothing. Only the ACK is not its own.
    const own = canFrame(NODES[1] as (typeof NODES)[0]);
    expect(first?.bus.filter((b, i) => b.level !== own[i]?.level)).toEqual([{ level: 0, field: "ack", stuff: false }]);
    expect(r.counters.every((c) => c.tec === 0 && c.rec === 0)).toBe(true);
  });

  it("repeats a disturbed frame by itself, and the counters remember it", () => {
    const r = run({ fault: "hit" });
    expect(r.attempts.map((a) => a.outcome)).toEqual(["bit", "ok", "ok", "ok"]);
    expect(r.attempts[0]?.counters).toEqual([{ tec: 0, rec: 1, state: "active" }, { tec: 8, rec: 0, state: "active" }, { tec: 0, rec: 1, state: "active" }]);
    expect(r.delivered).toEqual([1, 0, 2]);
    expect(r.counters[1]?.tec).toBe(7);
  });

  it("takes a broken node off the bus after 32 errors, and the others get through before", () => {
    const r = run({ fault: "broken" });
    expect(r.counters[1]).toMatchObject({ tec: 256, state: "off" });
    expect(r.attempts.filter((a) => a.outcome === "bit")).toHaveLength(32);
    // It becomes error-passive with the 16th: from then on it waits, and the others go first.
    expect(r.attempts.findIndex((a) => a.outcome === "ok")).toBe(16);
    expect(r.delivered).toEqual([0, 2]);
  });

  it("a node alone gets no ACK: it never stops trying, and never goes off", () => {
    const r = run({ fault: "alone" });
    expect(r.attempts.every((a) => a.outcome === "ack")).toBe(true);
    expect(r.counters[0]).toMatchObject({ tec: 128, state: "passive" });
    expect(r.delivered).toEqual([]);
  });

  it("two nodes with one identifier both win, and collide in the data", () => {
    const r = run({ nodes: [{ id: 0x100, data: [1, 2] }, { id: 0x100, data: [1, 3] }, NODES[2] as (typeof NODES)[0]] });
    expect(r.attempts[0]).toMatchObject({ winners: [0, 1], outcome: "bit" });
    expect(r.attempts.filter((a) => a.outcome === "bit").length).toBeGreaterThan(10);
    // Once both are error-passive, whoever reads its bit wrong drops out in silence.
    expect(r.delivered).toHaveLength(3);
  });
});
