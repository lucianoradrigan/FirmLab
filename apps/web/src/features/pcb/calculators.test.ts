import { describe, expect, it } from "vitest";
import { CALCULATORS, safeCompute } from "./calculators";

const defaults = (id: string) => {
  const calc = CALCULATORS.find((c) => c.id === id)!;
  return { calc, raw: Object.fromEntries(calc.fields.map((f) => [f.id, String(f.value)])) };
};

describe("calculators page", () => {
  it("opens on the handbook's own worked examples", () => {
    const trace = defaults("trace");
    expect(safeCompute(trace.calc, trace.raw)?.rows[0]?.value).toBeCloseTo(1.762, 3);
    const i2c = defaults("i2c");
    const r = safeCompute(i2c.calc, i2c.raw)!;
    expect(r.verdict).toBe("ok");
    expect(r.rows.map((x) => Math.round(x.value))).toEqual([967, 3541, 186]);
    const rs = defaults("rs485");
    expect(safeCompute(rs.calc, rs.raw)).toMatchObject({ verdict: "ok", rows: [{ value: expect.closeTo(235.7, 1) }] });
  });

  it("flags an I²C bus that no pull-up can serve", () => {
    const { calc, raw } = defaults("i2c");
    expect(safeCompute(calc, { ...raw, cbus: "400" })?.verdict).toBe("bad");
  });

  it("warns when the window exists but the chosen pull-up is outside it (Etapa 15.2)", () => {
    const { calc, raw } = defaults("i2c");
    // The default window is 967–3541 Ω: 10 kΩ is too slow, 680 Ω sinks too much current.
    expect(safeCompute(calc, { ...raw, rp: "10" })?.verdict).toBe("warn");
    expect(safeCompute(calc, { ...raw, rp: "0.68" })?.verdict).toBe("warn");
    expect(safeCompute(calc, { ...raw, rp: "2.2" })?.verdict).toBe("ok");
  });

  it("gives each calculator a topic, and states a verdict only where the handbook has a rule", () => {
    const withVerdict = CALCULATORS.filter((c) => {
      const raw = Object.fromEntries(c.fields.map((f) => [f.id, String(f.value)]));
      return safeCompute(c, raw)?.verdict !== undefined;
    }).map((c) => c.id);
    expect(withVerdict).toEqual(["i2c", "rs485"]);
  });

  it("accepts a decimal comma and refuses empty or out-of-range input", () => {
    const { calc, raw } = defaults("power");
    expect(safeCompute(calc, { ...raw, vin: "4,2" })?.rows[1]?.value).toBeCloseTo(0.18, 6);
    expect(safeCompute(calc, { ...raw, rprog: "" })).toBeNull();
    expect(safeCompute(calc, { ...raw, rprog: "0" })).toBeNull();
  });

  it("links every calculator to a handbook section", () => {
    for (const c of CALCULATORS) expect(c.unit).toMatch(/^[a-z0-9-]+$/);
  });
});
