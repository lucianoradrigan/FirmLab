// @vitest-environment node
import { visibleIn } from "@firmlab/pack-schema/nivel";
import { describe, expect, it } from "vitest";
import { MODULES } from "@/platform/module-registry";
import { BLOCKS, blockOf, POWER_PARTS } from "./blocks";

// Línea P, P5: charging a battery is taught only in the University.
describe("the power parts of the catalogue", () => {
  it("are sixteen, for the University only, and each has its block in the power section", () => {
    expect(POWER_PARTS).toHaveLength(16);
    for (const id of POWER_PARTS) {
      const m = MODULES.get(id);
      expect(m?.nivel, id).toBe("universidad");
      expect(visibleIn("colegio", m?.nivel), id).toBe(false);
      expect(BLOCKS.map((b) => b.id), id).toContain(blockOf(id));
    }
    expect(blockOf("lipo-1s")).toBeUndefined();
  });
  it("say how to be safe, and every one that holds a cell warns about a swollen one", () => {
    for (const id of POWER_PARTS) expect(MODULES.get(id)?.safety?.length, id).toBeGreaterThan(0);
    for (const id of ["cell-18650", "dw01a-protection", "mcp73831", "tp4056", "bq24074", "bq25895", "bq25887", "bq76920", "hy2213", "max17048"])
      expect(MODULES.get(id)?.safety?.some((s) => /hinchada/.test(typeof s === "string" ? s : s.es)), id).toBe(true);
  });
});
