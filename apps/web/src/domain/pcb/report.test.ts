import { describe, expect, it } from "vitest";
import index from "../../../../../packs/courses/pcb-v12/theory/index.json";
import cleanDrc from "../../../../../packs/courses/pcb-v12/kicad/devkitc-shield/views/drc.json";
import cleanErc from "../../../../../packs/courses/pcb-v12/kicad/devkitc-shield/views/erc.json";
import badDrc from "../../../../../packs/courses/pcb-v12/kicad/devkitc-shield-drc-error/views/drc.json";
import { drcResult, ercResult, EXPLAINED, ordered } from "./report";

describe("KiCad reports", () => {
  it("reads the reference shield as clean", () => {
    expect(ercResult(cleanErc)).toEqual({ ran: true, errors: 0, warnings: 0, violations: [] });
    const drc = drcResult(cleanDrc);
    expect(drc.ran && drc.errors + drc.warnings).toBe(0);
  });

  it("finds exactly the known clearance error in the variant", () => {
    const drc = drcResult(badDrc);
    if (!drc.ran) throw new Error("ran");
    expect(drc.violations.map((v) => [v.group, v.severity, v.type])).toEqual([["drc", "error", "clearance"]]);
    expect(drc.violations[0]!.items.map((i) => i.description).join(" ")).toMatch(/I2C_SCL[\s\S]*I2C_SDA|I2C_SDA[\s\S]*I2C_SCL/);
  });

  it("orders errors before warnings", () => {
    const vs = [
      { group: "drc", severity: "warning", type: "a", description: "", items: [] },
      { group: "drc", severity: "error", type: "b", description: "", items: [] },
    ] as const;
    expect(ordered(vs).map((v) => v.type)).toEqual(["b", "a"]);
  });

  it("explains violations with sections that exist", () => {
    const units = new Set(index.groups.flatMap((g) => g.units.map((u) => u.id)));
    for (const [type, unit] of Object.entries(EXPLAINED)) expect(units.has(unit), type).toBe(true);
  });
});
