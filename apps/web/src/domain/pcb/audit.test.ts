import { describe, expect, it } from "vitest";
import bmi270 from "../../../../../packs/components/bmi270/component.json";
import { auditFootprint, comparePins } from "./audit";

// The numbers the API returns for Package_LGA:Bosch_LGA-14_3x2.5mm_P0.5mm (KiCad 10.0.8).
const lga14 = {
  padCount: 14,
  pitch: 0.5,
  smd: true,
  pad1: {},
  courtyard: { w: 3.7, h: 3.2 },
  fab: { w: 3, h: 2.5 },
  pads: Array.from({ length: 14 }, (_, i) => ({ number: String(i + 1), paste: true, mask: true, tht: false })),
};

describe("footprint audit", () => {
  it("accepts KiCad's Bosch LGA-14 for the BMI270", () => {
    const rows = auditFootprint(lga14, { pins: 14, pitch: 0.5, body: { w: 2.5, h: 3 } });
    expect(rows.map((r) => r.id)).toEqual(["pads", "pitch", "body", "pad1", "courtyard", "paste"]);
    expect(rows.every((r) => r.ok)).toBe(true);
  });

  it("catches a wrong pitch, a missing pad and pads without paste", () => {
    const bad = { ...lga14, padCount: 13, pitch: 0.65, pads: lga14.pads.map((p, i) => (i === 0 ? { ...p, paste: false } : p)) };
    const rows = auditFootprint(bad, { pins: 14, pitch: 0.5 });
    expect(rows.filter((r) => !r.ok).map((r) => r.id)).toEqual(["pads", "pitch", "paste"]);
  });
});

describe("pin comparison", () => {
  it("matches by number and reports differences", () => {
    const rows = comparePins(bmi270.pins, [
      ...bmi270.pins.filter((p) => p.number !== 9).map((p) => ({ number: String(p.number), name: p.name })),
      { number: "9", name: "NC" },
    ]);
    expect(rows).toHaveLength(14);
    expect(rows.filter((r) => !r.same)).toEqual([{ number: "9", want: "INT2", have: "NC", same: false }]);
  });
});
