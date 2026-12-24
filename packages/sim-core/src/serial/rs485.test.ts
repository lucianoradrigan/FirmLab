import { describe, expect, it } from "vitest";
import { modbusCrc, modbusSilenceUs, rs485, RS485_ANSWER, RS485_REQUEST, type Rs485Setup } from "./rs485.ts";

const GOOD: Rs485Setup = { baud: 9600, release: "sent", delayUs: 2000, bias: true, swapped: false };
const run = (over: Partial<Rs485Setup> = {}) => rs485({ ...GOOD, ...over });

describe("a half-duplex RS-485 pair", () => {
  it("carries real Modbus frames", () => {
    expect(RS485_REQUEST).toEqual([0x01, 0x03, 0, 0, 0, 0x01, 0x84, 0x0a]);
    // A frame with its own CRC behind leaves 0.
    expect(modbusCrc(RS485_ANSWER)).toEqual([0, 0]);
    expect(modbusSilenceUs(9600)).toBeCloseTo(4010, 0);
    expect(modbusSilenceUs(115200)).toBe(1750);
  });

  it("asks and is answered if the driver is let go when the last stop bit has left", () => {
    const r = run();
    expect(r.outcome).toBe("ok");
    expect(r.answer.map((c) => c.read)).toEqual(RS485_ANSWER);
    expect(r.fightUs).toBe(0);
    expect(r.spans.some((s) => s.line === "floating")).toBe(true);
  });

  it("let go too soon, the end of the request is cut and nobody answers", () => {
    const empty = run({ release: "empty" });
    expect(empty.outcome).toBe("request-cut");
    expect(empty.request.map((c) => c.ok)).toEqual([true, true, true, true, true, true, true, false]);
    expect(empty.slaveDrives).toBeNull();
    expect(run({ release: "write" }).request.filter((c) => c.ok)).toHaveLength(0);
  });

  it("a fixed wait works at 9600 baud and fights with the answer at 115200", () => {
    expect(run({ release: "delay" }).outcome).toBe("ok");
    const fast = run({ release: "delay", baud: 115200 });
    expect(fast.outcome).toBe("fight");
    expect(fast.fightUs).toBeGreaterThan(50);
    expect(fast.fightUs).toBeLessThanOrEqual(250);
    expect(fast.answer.some((c) => !c.ok)).toBe(true);
    expect(run({ baud: 115200 }).outcome).toBe("ok");
  });

  it("without bias, a pair that nobody drives is read as data", () => {
    const r = run({ bias: false });
    expect(r.request.every((c) => c.ok)).toBe(true);
    expect(r.outcome).toBe("floating");
  });

  it("with A and B crossed the slave reads everything upside down, and says nothing", () => {
    const r = run({ swapped: true });
    expect(r.outcome).toBe("swapped");
    expect(r.request.some((c) => c.ok)).toBe(false);
    expect(r.answer).toEqual([]);
  });
});
