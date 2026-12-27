import { describe, expect, it } from "vitest";
import { freshBattery, LIPO_1500, stepBattery } from "./battery.ts";
import { AP2112K, cellFuse, runtime, TPS63020 } from "./budget.ts";
import { type CellSpec, type CellState, INR18650P28A, NCR18650B, ocv, packVolts, resistance, socAt, stepCell } from "./cells.ts";
import { bq24074, bq25895, chargerAmps, chargeStep, type ChargeOptions, JEITA, linearWatts, mcp73831, mcp73831Amps, runCharge, startCharge } from "./charger.ts";
import { batteryError, dividerAmps, pinVolts, reviewDivider, settling, tau } from "./divider.ts";
import { balanceMinutes, bleedAmps, bleedWatts, HY2213, runPack } from "./packs.ts";
import { DW01A, PROTECTED, protect, runFault, tripAmps } from "./protection.ts";
import { linkFactor, qiChain, RECEIVER_PEAK, systemEfficiency } from "./wireless.ts";

const divider = (top: number, bottom: number, farads = 100e-9, switched = false) => ({ top, bottom, farads, switched });
const usb = { volts: 5, amps: 1.5 };

describe("the plan's control values (P5)", () => {
  it("MCP73831T-2ACI: ends at 7.5 % and recharges below 96.5 % (options table, p. 26)", () => {
    const charger = mcp73831(2000);
    expect(charger.termA).toBeCloseTo(0.0375, 9);
    expect(charger.rechargeV).toBeCloseTo(4.053, 9);
    // It fills the cell, stops, and starts again only once the cell has fallen under 4.053 V.
    const from = (soc: number) => {
      let state = startCharge({ soc, tempC: 25 });
      let last = 0;
      for (let s = 0; s < 40_000 && state.stage !== "done"; s += 5) {
        const n = chargeStep({ charger, spec: INR18650P28A, input: usb, ambientC: 25 }, state, 5);
        state = n.state;
        if (state.stage !== "done") last = n.amps;
      }
      return { state, last };
    };
    const { state, last } = from(0.9);
    expect(state.stage).toBe("done");
    expect(last).toBeGreaterThan(0.0375);
    expect(last).toBeLessThan(0.0385);
    const stage = (volts: number) => chargeStep({ charger, spec: INR18650P28A, input: usb, ambientC: 25 }, { ...state, cell: { soc: socAt(volts), tempC: 25 } }, 1).state.stage;
    expect(stage(4.1)).toBe("done");
    expect(stage(4.0)).toBe("current");
  });
  it("MCP73831: 2 kΩ and 10 kΩ give 500 and 100 mA", () => {
    expect(mcp73831Amps(2000)).toBeCloseTo(0.5, 12);
    expect(mcp73831Amps(10_000)).toBeCloseTo(0.1, 12);
  });
  it("dissipates 1.54 W at 5.5 V with the cell at 2.7 V and 550 mA", () => expect(linearWatts(5.5, 2.7, 0.55)).toBeCloseTo(1.54, 9));
  it("200k/100k with 2S at 8.4 V: 2.80 V, 28 µA, 6.67 ms with 100 nF", () => {
    const d = divider(200e3, 100e3);
    expect(pinVolts(d, 8.4)).toBeCloseTo(2.8, 9);
    expect(dividerAmps(d, 8.4)).toBeCloseTo(28e-6, 12);
    expect(tau(d)).toBeCloseTo(6.667e-3, 6);
    expect(settling(d, 8.4, tau(d))).toBeCloseTo(2.8 * (1 - Math.exp(-1)), 9);
  });
  it("390k/100k at 12.6 V is 2.57 V; 330k/100k is 2.93 V and is refused", () => {
    expect(pinVolts(divider(390e3, 100e3), 12.6)).toBeCloseTo(2.571, 3);
    expect(pinVolts(divider(330e3, 100e3), 12.6)).toBeCloseTo(2.93, 3);
    expect(reviewDivider(divider(330e3, 100e3), 9, 12.6)).toContain("too-high");
    expect(reviewDivider(divider(390e3, 100e3), 9, 12.6)).not.toContain("too-high");
  });
  it("33 Ω at 4.2 V: 127 mA and 0.53 W; 50 mAh in about 24 min; at 400 mA, 7.5 min", () => {
    expect(bleedAmps(4.2, 33)).toBeCloseTo(0.127, 3);
    expect(bleedWatts(4.2, 33)).toBeCloseTo(0.53, 2);
    expect(balanceMinutes(50, bleedAmps(4.2, 33))).toBeCloseTo(23.6, 1);
    expect(balanceMinutes(50, 0.4)).toBeCloseTo(7.5, 9);
  });
  it("a linear regulator from 4.2 to 3.3 V at 500 mA: 0.45 W", () => expect(linearWatts(4.2, 3.3, 0.5)).toBeCloseTo(0.45, 9));
});

describe("cells one by one", () => {
  it("equal cells add up to the pack of battery.ts (SYS-01)", () => {
    const spec: CellSpec = { ...NCR18650B, capacityMah: LIPO_1500.capacityMah, rOhm: LIPO_1500.rIntMilliohmPerCell / 1000 };
    for (const cells of [1, 2, 3] as const)
      // Down to empty: battery.ts stops there, and a cell alone goes on down.
      for (const soc of [1, 0.8, 0.43, 0.12])
        for (const amps of [0, 1.5, 10]) {
          const pack = stepBattery(freshBattery({ ...LIPO_1500, cells }, soc), amps, 60_000, { ...LIPO_1500, cells });
          const each = stepCell(spec, { soc, tempC: 25 }, -amps, 60, 25).cell;
          expect(each.soc).toBeCloseTo(pack.soc, 12);
          expect(packVolts(Array.from({ length: cells }, () => ({ spec, state: { soc: each.soc, tempC: 25 } })), -amps)).toBeCloseTo(pack.volts, 9);
        }
  });
  it("goes on under empty, down to nothing", () => {
    expect(ocv(-0.05)).toBeCloseTo(2.5, 9);
    expect(ocv(-5)).toBe(0);
    expect(stepCell(NCR18650B, { soc: 0, tempC: 25 }, -1, 600, 25).cell.soc).toBeLessThan(0);
    // The charger brings it back with a tenth of its current first.
    const run = runCharge({ cell: NCR18650B, start: { soc: -0.05, tempC: 25 }, charger: bq24074(0.8), input: { volts: 5, amps: 1.5 }, ambient: 25 });
    expect(run.samples[0]).toMatchObject({ stage: "precharge" });
    expect(run.samples[0]?.amps).toBeCloseTo(0.08, 6);
    expect(run.end).toBe("timeout");
  });
  it("knows its charge from its voltage at rest, and a cold cell resists more", () => {
    for (const soc of [0, 0.12, 0.5, 0.97, 1.05]) expect(socAt(ocv(soc))).toBeCloseTo(soc, 6);
    expect(resistance(NCR18650B, 0)).toBeGreaterThan(2 * NCR18650B.rOhm);
    expect(resistance(NCR18650B, 25)).toBe(NCR18650B.rOhm);
  });
});

/** Chargers, cells, starting points and temperatures of normal use. */
const cases: ChargeOptions[] = [mcp73831(2000), mcp73831(10_000), bq24074(0.8), bq25895(1.6, 0.128, JEITA)].flatMap((charger) =>
  [NCR18650B, INR18650P28A].flatMap((cell) =>
    [0, 0.05, 0.5, 0.95].flatMap((soc) => [5, 25, 40].map((ambient): ChargeOptions => ({ cell, charger, input: usb, ambient, start: { soc, tempC: ambient }, maxS: 40_000 }))),
  ),
);

describe("charging a cell (P5.2 to P5.4)", () => {
  it("never takes a cell past its full voltage in normal use", () => {
    for (const o of cases) expect(runCharge(o).maxV).toBeLessThanOrEqual(o.charger.fullV + 1e-6);
  });
  it("puts in what is stored plus what is lost (0.1 %)", () => {
    for (const o of cases) {
      const { energy: e } = runCharge(o);
      expect(Math.abs(e.in - e.stored - e.cellLoss)).toBeLessThan(1e-3 * Math.max(1, e.in));
    }
  });
  it("gives no charge out of the temperature window", () => {
    for (const charger of [bq24074(0.8), bq25895(1.6), bq25895(1.6, 0.256, JEITA)])
      for (const ambient of [(s: number) => 25 - s / 200, (s: number) => 25 + s / 150]) {
        const run = runCharge({ cell: NCR18650B, charger, input: usb, ambient, start: { soc: 0.2, tempC: 25 }, maxS: 9000 });
        const w = charger.temp!;
        const out = run.samples.filter((s) => s.cellC < w.min || s.cellC > w.max);
        expect(out.length).toBeGreaterThan(0);
        for (const s of out) {
          expect(s.amps).toBe(0);
          expect(["cold", "hot"]).toContain(s.stage);
        }
      }
  });
  it("goes through precharge, current, voltage and done, and recharges when used", () => {
    const run = runCharge({ cell: NCR18650B, charger: bq24074(0.8), input: usb, ambient: 25, start: { soc: 0, tempC: 25 }, maxS: 40_000, load: (s) => (s > 30_000 ? 0.4 : 0) });
    const order = [...new Set(run.samples.map((s) => s.stage))];
    expect(order.slice(0, 1)).toEqual(["current"]);
    expect(order).toEqual(expect.arrayContaining(["voltage", "done"]));
    expect(run.samples.findIndex((s) => s.stage === "done")).toBeLessThan(run.samples.findLastIndex((s) => s.stage === "current" || s.stage === "voltage"));
  });
  it("a flat cell gets a tenth; one that does not come up stops the timer", () => {
    const flat: CellState = { soc: 0, tempC: 25 };
    const weak = { ...bq24074(0.8), preV: 3.2 };
    const run = runCharge({ cell: NCR18650B, charger: weak, input: usb, ambient: 25, start: flat, maxS: 6000 });
    expect(run.samples[0]).toMatchObject({ stage: "precharge" });
    expect(run.samples[0]!.amps).toBeCloseTo(0.08, 6);
    const shorted = runCharge({ cell: { ...NCR18650B, capacityMah: 1e6 }, charger: weak, input: usb, ambient: 25, start: flat, maxS: 6000 });
    expect(shorted.end).toBe("timeout");
    expect(shorted.samples.at(-1)!.amps).toBe(0);
  });
  it("without a cell there is voltage and no current", () => {
    const run = runCharge({ cell: null, charger: bq24074(0.8), input: usb, ambient: 25, start: { soc: 0, tempC: 25 }, maxS: 100 });
    expect(run.end).toBe("no-cell");
    expect(run.samples.every((s) => s.amps === 0)).toBe(true);
  });
  it("a linear charger's own heat lowers its current; more copper gives part of it back (P5.3)", () => {
    const hot = chargerAmps(mcp73831(2000), 0.5, 3.3, { volts: 5.5, amps: 2 }, 2, 25);
    const copper = chargerAmps(mcp73831(2000, 130), 0.5, 3.3, { volts: 5.5, amps: 2 }, 2, 25);
    expect(hot.amps).toBeLessThan(0.2);
    expect(copper.amps).toBeGreaterThan(hot.amps);
    expect(hot.junctionC).toBeCloseTo(25 + 230 * hot.heatW, 9);
    expect(chargerAmps(mcp73831(10_000), 0.1, 3.7, usb, 2, 25).amps).toBeCloseTo(0.1, 3);
  });
  it("the supply limits a fast charge, and the firmware halves it when cool (P5.4)", () => {
    const at = (volts: number, amps: number) => chargerAmps(bq25895(3), 3, 3.7, { volts, amps }, amps, 25).amps;
    expect(at(5, 0.5)).toBeCloseTo((0.5 * 5 * 0.91) / 3.7, 6);
    expect(at(9, 3)).toBeCloseTo(3, 6);
    const cool = runCharge({ cell: NCR18650B, charger: bq25895(1.6, 0.128, JEITA), input: { volts: 9, amps: 3 }, ambient: 5, start: { soc: 0.3, tempC: 5 }, maxS: 60 });
    expect(cool.samples[0]!.amps).toBeCloseTo(0.8, 6);
  });
  it("a load on the cell keeps the charge from ending; on a power path it ends (P5.6)", () => {
    const base = { cell: NCR18650B, charger: bq24074(0.8), input: usb, ambient: 25, start: { soc: 0.5, tempC: 25 }, load: () => 0.2, maxS: 18_000 };
    expect(runCharge(base).doneS).toBeNull();
    expect(runCharge({ ...base, powerPath: true }).doneS).not.toBeNull();
    // Over what the input gives, the cell helps.
    const helped = runCharge({ ...base, input: { volts: 5, amps: 0.5 }, load: () => 0.9, powerPath: true, maxS: 60 });
    expect(helped.samples[0]!.amps).toBeCloseTo(-0.4, 6);
  });
});

describe("cells in series (P5.5)", () => {
  const two = (a: number, b: number) => [a, b].map((soc) => ({ spec: NCR18650B, start: { soc, tempC: 25 } }));
  it("the pack reads right with one cell past full; watching each cell, none is", () => {
    const blind = runPack({ cells: two(0.5, 0.4), fastA: 1.6, termA: 0.1, watch: "pack", balance: null });
    expect(Math.max(...blind.samples.map((s) => s.volts))).toBeLessThanOrEqual(8.4 + 1e-6);
    expect(blind.maxCellV).toBeGreaterThan(4.22);
    const seen = runPack({ cells: two(0.5, 0.4), fastA: 1.6, termA: 0.1, watch: "cells", balance: null });
    expect(seen.maxCellV).toBeLessThanOrEqual(4.2 + 1e-6);
  });
  it("a HY2213 on each cell levels them at the end of the charge, but does not stop a charger that pushes", () => {
    const own = { ohms: 62, fromV: HY2213.onV, deltaV: 0, aloneToV: HY2213.offV };
    const run = (ahead: number, balance: typeof own | null) => runPack({ cells: two(0.3, 0.3 + ahead), fastA: 1, termA: 0.1, watch: "pack", balance, maxS: 6 * 3600 });
    const [bare, small, big] = [run(0.02, null), run(0.02, own), run(0.1, own)];
    expect(small.spreadV).toBeLessThan(bare.spreadV);
    // It drains the fuller one no further than 4.190 V.
    expect(Math.max(...small.samples.at(-1)!.cells.map((c) => c.volts))).toBeGreaterThan(4.18);
    expect(big.maxCellV).toBeGreaterThan(4.22);
    // It compares nothing: under 4.20 V, no cell drains.
    expect(big.samples.filter((s) => s.cells.some((c) => c.bleeding)).every((s) => Math.max(...s.cells.map((c) => c.volts)) > 4.15)).toBe(true);
  });
  it("balancing levels them, faster at 400 mA than through 33 Ω", () => {
    const run = (ohms: number) => runPack({ cells: two(0.5, 0.35), fastA: 1.6, termA: 0.1, watch: "cells", balance: { ohms, fromV: 3.7, deltaV: 0.02 }, maxS: 10 * 3600 });
    const slow = run(33);
    const fast = run(10.5);
    for (const r of [slow, fast]) {
      expect(r.maxCellV).toBeLessThanOrEqual(4.2 + 1e-6);
      expect(r.doneS).not.toBeNull();
      expect(r.spreadV).toBeLessThan(0.02);
    }
    expect(fast.doneS!).toBeLessThan(slow.doneS!);
    expect(runPack({ cells: two(0.5, 0.45), fastA: 1.6, termA: 0.1, watch: "cells", balance: null }).spreadV).toBeGreaterThan(0.04);
  });
});

describe("protecting a cell (P5.6)", () => {
  it("opens at 0.15 V over its two transistors", () => expect(tripAmps()).toBeCloseTo(3.57, 2));
  it.each(["overcharge", "overdischarge", "overcurrent", "short"] as const)("%s: opens after its delay, and without it nothing stops", (kind) => {
    const run = runFault(kind, true);
    expect(run.trip).toBe(kind);
    expect(run.samples.at(-1)!.amps).toBe(0);
    expect(runFault(kind, false).samples.at(-1)!.amps).not.toBe(0);
  });
  it("an instant under the delay is let through, and an empty cell waits for a charger", () => {
    const blip = protect(PROTECTED, 3.8, 6, DW01A.overcurrentS / 2);
    expect(blip).toMatchObject({ trip: null, discharge: true });
    expect(protect(blip, 3.8, 1, 0.001)).toEqual(PROTECTED);
    const empty = protect(PROTECTED, 2.3, 0.2, 1);
    expect(empty).toMatchObject({ trip: "overdischarge", charge: true, discharge: false });
    expect(protect(empty, 3.2, 0, 1).trip).toBe("overdischarge");
    expect(protect(empty, 3.2, -0.5, 1).trip).toBeNull();
  });
});

describe("Qi and the budget (P5.7, P5.8)", () => {
  it("the whole way is well under the receiver's 93 %", () => {
    const best = qiChain({ outW: 5, offsetMm: 0, metal: false, cellV: 3.8 });
    expect(systemEfficiency(3.5)).toBeLessThan(RECEIVER_PEAK);
    expect(best.total).toBeLessThan(0.6);
    expect(best.cellW).toBeLessThan(best.outW);
    expect(best.inW).toBeGreaterThan(best.outW);
    expect(linkFactor(0)).toBe(1);
    expect(qiChain({ outW: 5, offsetMm: 6, metal: false, cellV: 3.8 }).inW).toBeGreaterThan(best.inW);
    expect(qiChain({ outW: 5, offsetMm: 20, metal: false, cellV: 3.8 }).stop).toBe("far");
    expect(qiChain({ outW: 5, offsetMm: 0, metal: true, cellV: 3.8 })).toMatchObject({ stop: "metal", cellW: 0 });
  });
  it("a linear regulator leaves charge in the cell that a buck-boost uses", () => {
    const linear = runtime(NCR18650B, AP2112K, 0.05, 0.5);
    const boost = runtime(NCR18650B, TPS63020, 0.05, 0.5);
    expect(linear.stopV).toBeCloseTo(3.3 + (0.25 * 0.5) / 0.6 + 0.0225, 6);
    expect(linear.usable).toBeLessThan(0.96);
    expect(boost.usable).toBeCloseTo(1, 9);
    expect(boost.hours).toBeGreaterThan(linear.hours);
    // By hand: usable charge over the current.
    expect(linear.hours).toBeCloseTo((3.35 * linear.usable) / (0.05 + 55e-6), 6);
    expect(cellFuse(0.5, AP2112K, 6.7)).toBe(1);
  });
  it("the ADC's ±50 mV grow with the divider; 100k/100k falls in the start-up band", () => {
    expect(batteryError(divider(100e3, 100e3))).toBeCloseTo(0.1, 12);
    expect(batteryError(divider(200e3, 100e3))).toBeCloseTo(0.15, 12);
    expect(reviewDivider(divider(100e3, 100e3), 3, 4.2)).toContain("boot-trap");
    expect(reviewDivider(divider(100e3, 100e3, 100e-9, true), 3, 4.2)).toEqual([]);
  });
});
