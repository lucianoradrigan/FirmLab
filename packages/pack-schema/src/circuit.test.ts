import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CircuitChipsSchema, CircuitSchema } from "./circuit.ts";

const folder = new URL("../../../packs/circuits/", import.meta.url);
const read = (name: string): unknown => JSON.parse(readFileSync(new URL(name, folder), "utf8"));
const chips = CircuitChipsSchema.parse(read("parts.json"));

describe("the circuits' packs (packs/circuits)", () => {
  it.each(Object.entries(chips))("%s: each pin once, with its data sheet and its KiCad footprint", (_, chip) => {
    const nums = chip.pins.map((p) => p.num);
    expect(new Set(nums).size).toBe(nums.length);
    expect(chip.footprint).toMatch(/^[\w.-]+:[\w.,\-+()]+$/);
    expect(chip.datasheet.url).toMatch(/^https:/);
  });

  it("each circuit's nets name pins its chips have", () => {
    for (const file of readdirSync(folder).filter((f) => f.endsWith(".json") && f !== "parts.json")) {
      const c = CircuitSchema.parse(read(file));
      expect(`${c.id}.json`).toBe(file);
      for (const p of c.groups.flatMap((g) => g.parts)) {
        if ("kind" in p || p.chip.startsWith("module:")) continue;
        const chip = chips[p.chip];
        expect(chip, `${file}: ${p.chip}`).toBeDefined();
        const names = new Set(chip?.pins.flatMap((q) => [q.num, q.name]));
        for (const pin of Object.keys(p.nets)) expect(names.has(pin), `${file}: ${p.ref} ${pin}`).toBe(true);
      }
    }
  });
});
