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
    expect(r.ok).toBe(true);
    expect(r.rows.map((x) => Math.round(x.value))).toEqual([967, 3541, 186]);
    const rs = defaults("rs485");
    expect(safeCompute(rs.calc, rs.raw)).toMatchObject({ ok: true, rows: [{ value: expect.closeTo(235.7, 1) }] });
  });

  it("flags an I²C bus that no pull-up can serve", () => {
    const { calc, raw } = defaults("i2c");
    expect(safeCompute(calc, { ...raw, cbus: "400" })?.ok).toBe(false);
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
