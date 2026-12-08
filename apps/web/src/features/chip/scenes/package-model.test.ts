import { describe, expect, it } from "vitest";
import type { ChipPackage } from "@/domain/chip";
import { contacts, packageModel } from "./package-model";

const base = { part: "mcu", text: "", source: { doc: "C", section: "1" } } as const;

describe("a chip's package, drawn from its datasheet (Etapa 14.4)", () => {
  it("draws the ATmega328P's DIP-28 to scale: 28 legs every 2.54 mm in two rows", () => {
    const pkg: ChipPackage = { ...base, kind: "dip", pins: 28, bodyMm: [34.67, 7.24, 3.43], pitchMm: 2.54 };
    const m = packageModel(pkg);
    expect(contacts(m)).toBe(28);
    expect(m.toScale).toBe(true);
    const xs = [...new Set(m.pieces.filter((p) => p.material === "lead").map((p) => p.at[0].toFixed(2)))].map(Number);
    expect(xs).toHaveLength(14);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(13 * 2.54);
    expect(m.length).toBeCloseTo(34.67);
  });

  it("draws the STM32G474RE's LQFP64 to scale: 16 leads a side at 0.5 mm", () => {
    const m = packageModel({ ...base, kind: "lqfp", pins: 64, bodyMm: [10, 10, 1.4], pitchMm: 0.5 });
    expect(contacts(m)).toBe(64);
    const body = m.pieces.find((p) => p.material === "body");
    expect(body?.size[0]).toBe(10);
  });

  it("draws a package with no public drawing schematic, with a lid to lift", () => {
    for (const kind of ["bga", "sip"] as const) {
      const m = packageModel({ ...base, kind });
      expect(m.toScale).toBe(false);
      expect(m.pieces.some((p) => p.group === "lid")).toBe(true);
      expect(contacts(m)).toBeGreaterThan(0);
    }
  });

  it("layers the SiP as Raspberry Pi's cross-section does: two dies around an interposer", () => {
    const m = packageModel({ ...base, kind: "sip" });
    const y = (material: string, group = "base") => m.pieces.find((p) => p.material === material && p.group === group)?.at[1] ?? NaN;
    expect(y("die")).toBeLessThan(y("interposer"));
    expect(y("interposer")).toBeLessThan(y("die", "top"));
  });
});
