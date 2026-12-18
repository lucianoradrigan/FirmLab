import { describe, expect, it } from "vitest";
import type { ProjectState } from "@/domain/integration";
import { checkWiring, severityOf } from "@/domain/project-wiring";
import { buildNetlist } from "@/domain/schematic/netlist";
import { catalog } from "@/platform/module-registry";
import { autoPins, colegioPin, protectionsOf } from "./protection";

const UNO = "arduino-uno-r3";
const add = (s: ProjectState, id: string, module: string): ProjectState => {
  const part = { id, module, board: UNO, pins: {} };
  return { ...s, parts: [...(s.parts ?? []), { ...part, pins: autoPins(s, part) }] };
};

describe("Colegio wires with the Projects engine (Etapa 26.6)", () => {
  it("connects every Colegio part on its own, on simple pins, without errors", () => {
    let s: ProjectState = { boards: [UNO], links: [], increments: [], parts: [] };
    for (const m of ["led", "button", "potentiometer", "ldr", "buzzer-passive", "servo", "hc-sr04"]) s = add(s, m, m);
    for (const p of s.parts ?? []) {
      const mod = catalog.module(p.module);
      expect(Object.keys(p.pins).sort()).toEqual((mod?.signals ?? []).map((x) => x.name).sort());
      for (const pin of Object.values(p.pins)) expect(colegioPin(pin)).toBe(true);
      // Digital parts on D2–D13, analog ones on A0–A5.
      const analog = (mod?.signals ?? []).every((x) => x.needs === "adc");
      for (const pin of Object.values(p.pins)) expect(pin.startsWith("PC")).toBe(analog);
    }
    expect(checkWiring(s, catalog).filter((w) => severityOf(w) === "error")).toEqual([]);
  });

  it("says what keeps each part safe: the LED's resistor, the light divider, the servo's supply", () => {
    let s: ProjectState = { boards: [UNO], links: [], increments: [], parts: [] };
    for (const m of ["led", "ldr", "servo"]) s = add(s, m, m);
    const n = buildNetlist(s, catalog, { boardName: (b) => b, partName: (m) => m });
    const kinds = protectionsOf(n, s).map((p) => `${p.part}:${p.kind}${p.value ? `:${p.value}` : ""}`);
    expect(kinds).toEqual(expect.arrayContaining(["led:led:680", "ldr:light:10k", "servo:supply"]));
  });
});
