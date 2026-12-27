import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FaultCasesSchema, FaultViewsSchema } from "./fault-cases.ts";

const COURSE = fileURLToPath(new URL("../../../packs/courses/pcb-v12/", import.meta.url));
const DIR = join(COURSE, "kicad/tutorials/find-the-fault");
const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const spec = FaultCasesSchema.parse(json(join(DIR, "cases.json")));
const views = FaultViewsSchema.parse(json(join(DIR, "views/index.json")));

describe("find the fault", () => {
  it("covers the fifteen failure modes and the eight cases, each with its unit of the handbook", () => {
    const keys = Object.keys(spec.cases);
    expect(keys.filter((k) => k.startsWith("m"))).toHaveLength(15);
    expect(keys.filter((k) => k.startsWith("c"))).toHaveLength(8);
    const units = Object.values(spec.cases).map((c) => c.unit);
    expect(new Set(units).size).toBe(23);
    expect(units.filter((u) => !existsSync(join(COURSE, "theory/units", `${u}.json`)))).toEqual([]);
  });

  it("KiCad found in each board just what the case says", () => {
    expect(Object.keys(views.states)).toEqual(Object.keys(spec.states));
    for (const [name, state] of Object.entries(spec.states)) {
      expect(views.states[name]?.erc, name).toBe(state.erc?.length);
      expect(views.states[name]?.drc, name).toBe(state.drc?.length);
      expect(views.states[name]?.unrouted, name).toBe(state.unrouted);
    }
  });

  it("has every picture and project on disk, and none left over", () => {
    const names = [
      ...Object.values(views.states).map((s) => s.zip),
      ...Object.values(views.cases).flatMap((c) => [c.wrong, c.right].flatMap((p) => [p.after.wide.src, p.after.phone?.src])),
    ].filter((n) => n !== undefined);
    expect(names.filter((n) => !existsSync(join(DIR, "views", n)))).toEqual([]);
    expect(readdirSync(join(DIR, "views")).filter((f) => f !== "index.json" && !names.includes(f))).toEqual([]);
  });

  it("the two pictures of a case differ, and the right answer does not always sit in one place", () => {
    for (const [key, c] of Object.entries(views.cases)) expect(c.wrong.after.wide.src, key).not.toBe(c.right.after.wide.src);
    const places = Object.values(spec.cases).map((c) => c.answer);
    for (const place of [0, 1, 2]) expect(places.filter((p) => p === place).length).toBeGreaterThanOrEqual(6);
  });

  it("rejects a corrected board with findings, and a picture of another case", () => {
    const broken = (change: (s: typeof spec) => void) => {
      const copy = structuredClone(spec);
      change(copy);
      return FaultCasesSchema.safeParse(copy).success;
    };
    expect(broken(() => undefined)).toBe(true);
    expect(broken((s) => (s.states["m01-right"] = { ...s.states["m01-right"]!, drc: ["clearance"] }))).toBe(false);
    expect(broken((s) => (s.cases["m01"]!.wrong = s.cases["m02"]!.wrong))).toBe(false);
  });
});
