import { EIGHT_N_ONE } from "@firmlab/sim-core/serial";
import { describe, expect, it } from "vitest";
import { runExperiment, toCsv, toJson, type UartExperiment } from "./uart-lab";

const base: UartExperiment = { text: "Hola", tx: EIGHT_N_ONE(9600), rx: EIGHT_N_ONE(9600), drift: 0, chip: "atmega328p", reads: true, sendBreak: false };
const counts = (over: Partial<UartExperiment>) => runExperiment({ ...base, ...over }).counts;

describe("the UART panel's experiment", () => {
  it("a good line has no errors, and each of the four can be provoked", () => {
    expect(counts({})).toEqual({ framing: 0, parity: 0, overrun: 0, break: 0 });
    expect(counts({ rx: EIGHT_N_ONE(115_200) }).framing).toBeGreaterThan(0);
    expect(counts({ tx: { ...base.tx, parity: "even" }, rx: { ...base.rx, parity: "odd" } }).parity).toBe(4);
    expect(counts({ text: "0123456789", reads: false }).overrun).toBe(7);
    expect(counts({ sendBreak: true }).break).toBe(1);
    expect(counts({ text: "", sendBreak: true, rx: EIGHT_N_ONE(1200) }).break).toBe(1);
    expect(counts({ drift: 3 }).framing).toBe(0);
    // A slow receiver sees one good frame in a fast word: no error, and not what was sent.
    expect(runExperiment({ ...base, tx: EIGHT_N_ONE(115_200) })).toMatchObject({ same: false, counts: { framing: 0 } });
    expect(runExperiment({ ...base, sendBreak: true }).same).toBe(true);
    expect(counts({ drift: -8, text: "UUUU~~~~" }).framing).toBeGreaterThan(0);
  });

  it("names the bits of the first frame and exports what came", () => {
    const x: UartExperiment = { ...base, text: "U", tx: { ...base.tx, parity: "even" }, rx: { ...base.rx, parity: "even" } };
    const r = runExperiment(x);
    expect(r.bits.map((b) => b.kind)).toEqual(["start", ...Array.from({ length: 8 }, () => "data"), "parity", "stop"]);
    expect(toCsv(r)).toMatch(/^n,at_us,value,hex,errors,lost\n1,[\d.]+,85,0x55,,0\n$/);
    expect(JSON.parse(toJson(x, r))).toMatchObject({ sender: { name: "8E1" }, sent: [85], received: [{ value: 85 }] });
  });
});
