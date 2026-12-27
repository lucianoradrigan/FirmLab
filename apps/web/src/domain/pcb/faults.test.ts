import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { faultOfUnit } from "./faults";
import { PCB_COURSE } from "./tutorials";

const pack = (path: string): unknown => JSON.parse(readFileSync(join(__dirname, "../../../../../packs/courses/pcb-v12", path), "utf8"));

describe("the case of a handbook unit", () => {
  it("finds the twenty-three, and nothing in the other units", () => {
    const { cases } = pack("kicad/tutorials/find-the-fault/cases.json") as { cases: Record<string, { unit: string }> };
    const wanted = Object.fromEntries(Object.entries(cases).map(([key, c]) => [c.unit, key]));
    const ids = JSON.stringify(pack("theory/index.json")).matchAll(/"id":"([^"]+)"/g);
    const found = Object.fromEntries([...ids].map(([, id]) => [id, faultOfUnit(PCB_COURSE, id ?? "")]).filter(([, key]) => key));
    expect(found).toEqual(wanted);
    expect(faultOfUnit("firmware-v9", "1-anything")).toBeNull();
  });
});
