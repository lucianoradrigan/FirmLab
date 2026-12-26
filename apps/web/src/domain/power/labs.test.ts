import { describe, expect, it } from "vitest";
import { chipOf, loadCircuit } from "@/platform/circuit-registry";
import { BLOCKS } from "./blocks";
import { adcLab, balanceLab, CASES, chargeLab, fastLab, linearLab, nodeLab, qiLab, SAFE, shareLab, stagesOf } from "./labs";

const ids = (l: readonly { readonly id: string }[]) => l.map((f) => f.id);

describe("the power blocks (Línea P, P5)", () => {
  it("name circuits that exist, with the values the simulations use", async () => {
    for (const b of BLOCKS) for (const c of b.circuits) expect((await loadCircuit(c)).id).toBe(c);
    const parts = (await loadCircuit("power-charge")).groups.flatMap((g) => g.parts);
    const value = (net: string) => parts.flatMap((p) => ("kind" in p && p.kind === "R" && p.a === net ? [p.value] : []))[0];
    expect([value("ISET"), value("ILIM"), value("TMR")]).toEqual(["1.13k", "1.18k", "46.4k"]);
    expect(SAFE.fastA).toBeCloseTo(0.788, 3);
    expect(chipOf("bq24074")).toBeTruthy();
  });

  it("1: 100k/100k on one cell sits in the start-up trap, and the switch takes it out", () => {
    const plain = adcLab({ cells: 1, topK: 100, nf: 100, switched: false });
    expect(plain.empty[0]?.[1]).toBeCloseTo(1.5, 6);
    expect(plain.full[0]?.[1]).toBeCloseTo(2.1, 6);
    expect(ids(plain.findings)).toContain("boot-trap");
    const sw = adcLab({ cells: 1, topK: 100, nf: 100, switched: true });
    expect(ids(sw.findings)).toEqual([]);
    expect(sw.full[0]?.[1]).toBe(0);
    expect(sw.full.at(-1)?.[1]).toBeCloseTo(2.1, 2);
    expect(sw.errorV).toBeCloseTo(0.1, 9);
    expect(ids(adcLab({ cells: 3, topK: 330, nf: 100, switched: true }).findings)).toContain("too-high");
    expect(ids(adcLab({ cells: 3, topK: 390, nf: 100, switched: true }).findings)).not.toContain("too-high");
  });

  it("2: each case ends as its text says", () => {
    const end = (c: (typeof CASES)[number]) => chargeLab(c, "window").run.end;
    expect(CASES.map(end)).toEqual(["done", "done", "timeout", "no-cell", "cold", "done", "hot"]);
    // Half the current when cool: only with the JEITA profile does the cell's sheet hold.
    expect(chargeLab("cool", "jeita").top).toBeCloseTo(SAFE.fastA / 2, 3);
    expect(stagesOf(chargeLab("low", "window").run.samples).map((b) => b.stage)).toEqual(["precharge", "current", "voltage", "done"]);
  });

  it("3: with little copper, 500 mA is not 500 mA", () => {
    const small = linearLab({ ohms: 2000, inputV: 5, theta: 230, ambientC: 25 });
    expect(ids(small.findings)).toContain("throttled");
    expect(linearLab({ ohms: 10_000, inputV: 5, theta: 230, ambientC: 25 }).real).toBeCloseTo(0.1, 3);
    expect(small.wouldC).toBeCloseTo(255, 0);
  });

  it("4: the cell's sheet sets the limit, and the input can be short of it", () => {
    const base = { cell: "ncr", amps: 1.6, input: "pd9", tempC: 25, firmware: true } as const;
    expect(ids(fastLab(base).findings)).toEqual(["within"]);
    expect(ids(fastLab({ ...base, amps: 3 }).findings)).toContain("over-cell");
    expect(ids(fastLab({ ...base, cell: "p28a", amps: 3 }).findings)).toContain("within");
    expect(ids(fastLab({ ...base, input: "usb" }).findings)).toContain("input-limited");
    expect(ids(fastLab({ ...base, tempC: 5 }).findings)).toEqual(["within"]);
    expect(ids(fastLab({ ...base, tempC: 5, firmware: false }).findings)).toContain("over-cool");
    expect(ids(fastLab({ ...base, tempC: -5 }).findings)).toEqual(["cold"]);
  });

  it("5: watching the sum lets one cell past full with the right total", () => {
    const blind = balanceLab({ ahead: 0.1, watch: "pack", balancer: "none" });
    expect(blind.packV).toBeCloseTo(8.4, 2);
    expect(ids(blind.findings)).toEqual(["overcharged", "uneven"]);
    expect(ids(balanceLab({ ahead: 0.1, watch: "cells", balancer: "none" }).findings)).toEqual(["safe", "uneven"]);
    expect(ids(balanceLab({ ahead: 0.1, watch: "cells", balancer: "chip" }).findings)).toEqual(["safe"]);
  });

  it("6: the load on the cell delays the end, or prevents it; with its own path, no", () => {
    expect(ids(shareLab(0.3, true).findings)).toEqual(["shared"]);
    expect(ids(shareLab(0.3, false).findings)[0]).not.toBe("shared");
    expect(ids(shareLab(1, false).findings)).toEqual(["draining"]);
  });

  it("7 and 8: far or with metal it stops; a linear regulator leaves charge in the cell", () => {
    expect(ids(qiLab(5, 0, false).findings)).toEqual(["works"]);
    expect(qiLab(5, 0, false).chain.total).toBeLessThan(0.6);
    expect(ids(qiLab(5, 0, true).findings)).toEqual(["metal"]);
    expect(ids(qiLab(5, 14, false).findings)).toEqual(["far"]);
    const n = nodeLab({ avgMa: 20, peakMa: 500, endV: 3 });
    expect(ids(n.findings)).toContain("ldo-stops");
    expect(n.ldo.usable).toBeLessThan(n.buckboost.usable);
  });
});
