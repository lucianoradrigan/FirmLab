import { readdirSync, readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ModulePackSchema } from "./module.ts";
import { LabFileSchema, RouteCatalogSchema, visibleIn } from "./nivel.ts";

// Etapa 24.1: the section (nivel) as data. Without the field a pack is Universidad's.
const repo = new URL("../../../", import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, repo), "utf8"));

describe("the section a pack is shown in", () => {
  it("is Universidad's by default; ambos is in both sections", () => {
    expect(visibleIn("universidad", undefined)).toBe(true);
    expect(visibleIn("colegio", undefined)).toBe(false);
    expect(visibleIn("colegio", "colegio")).toBe(true);
    expect(visibleIn("universidad", "colegio")).toBe(false);
    expect(visibleIn("colegio", "ambos")).toBe(true);
    expect(visibleIn("universidad", "ambos")).toBe(true);
  });

  it("rejects a section that is not one", () => {
    const servo = read("packs/components/servo/module.json") as Record<string, unknown>;
    expect(ModulePackSchema.safeParse({ ...servo, nivel: "escuela" }).success).toBe(false);
  });

  it("marks for Colegio only parts that run on the Uno's USB power, or motors that go on the battery holder (T2b.1)", () => {
    const dir = new URL("packs/components/", repo);
    const colegio = readdirSync(dir)
      .filter((id) => existsSync(new URL(`${id}/module.json`, dir)))
      .map((id) => ModulePackSchema.parse(read(`packs/components/${id}/module.json`)))
      .filter((m) => visibleIn("colegio", m.nivel))
      .map((m) => m.id)
      .sort();
    expect(colegio).toEqual([
      "battery-3aa",
      "button",
      "buzzer-active",
      "buzzer-passive",
      "dc-motor",
      "hc-sr04",
      "keypad-4x4",
      "ldr",
      "led",
      "led-rgb",
      "potentiometer",
      "servo",
      "stepper-28byj48",
      "ws2812b-strip",
    ]);
  });

  it("every lab.json and the route catalog follow their schema", () => {
    const firmware = new URL("packs/firmware/", repo);
    for (const pack of readdirSync(firmware)) {
      const labs = new URL(`${pack}/labs/`, firmware);
      if (!existsSync(labs)) continue;
      for (const lab of readdirSync(labs)) {
        const file = `packs/firmware/${pack}/labs/${lab}/lab.json`;
        if (existsSync(new URL(file, repo))) expect(LabFileSchema.safeParse(read(file)).success, file).toBe(true);
      }
    }
    expect(RouteCatalogSchema.safeParse(read("packs/routes/catalog.json")).success).toBe(true);
  });
});
