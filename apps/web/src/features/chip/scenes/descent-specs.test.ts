import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { layerSpecs, type SpecChip } from "./descent-specs";

// Etapa 15.6: each board's chip shows its own qualities as it explodes, from its pack.
const chip = (id: string): SpecChip => {
  const pack = JSON.parse(readFileSync(resolve(__dirname, `../../../../../../packs/mcus/${id}/chip.json`), "utf8")) as {
    headline: SpecChip["headline"];
    about: { package?: SpecChip["package"] };
    blocks: SpecChip["blocks"];
  };
  return { headline: pack.headline, package: pack.about.package, blocks: pack.blocks };
};

describe("the descent's layer specs (Etapa 15.6)", () => {
  it("the board layer gives each chip's own headline numbers", () => {
    const uno = layerSpecs("board", chip("atmega328p"));
    expect(uno).toContainEqual(expect.objectContaining({ kind: "number", id: "cpu-mhz", value: 20, unit: "MHz" }));
    const s3 = layerSpecs("board", chip("esp32s3"));
    expect(s3).toContainEqual(expect.objectContaining({ kind: "number", id: "cores", value: 2 }));
    expect(layerSpecs("board", chip("bcm2712"))).toContainEqual(
      expect.objectContaining({ kind: "number", id: "cpu-ghz", value: 2.4, unit: "GHz" }),
    );
  });

  it("the package layer gives the drawing's facts, or says there is none", () => {
    expect(layerSpecs("package", chip("atmega328p"))).toEqual([
      { kind: "package", field: "kind", value: "dip" },
      { kind: "package", field: "pins", value: 28 },
      { kind: "package", field: "body", value: [34.7, 7.2, 3.4] },
      { kind: "package", field: "pitch", value: 2.54 },
    ]);
    expect(layerSpecs("package", chip("stm32g474"))).toEqual([
      { kind: "package", field: "kind", value: "lqfp" },
      { kind: "package", field: "pins", value: 64 },
      { kind: "package", field: "body", value: [10, 10, 1.4] },
      { kind: "package", field: "pitch", value: 0.5 },
    ]);
    expect(layerSpecs("package", chip("bcm2712"))).toEqual([
      { kind: "package", field: "kind", value: "bga" },
      { kind: "noDrawing" },
    ]);
    expect(layerSpecs("package", chip("rp3a0"))).toContainEqual({ kind: "noDrawing" });
  });

  it("the die layer counts the blocks by family, only the families the chip has", () => {
    const s3 = layerSpecs("die", chip("esp32s3"));
    expect(s3).toContainEqual({ kind: "family", family: "radio", count: expect.any(Number) as number });
    const total = s3.reduce((n, s) => n + (s.kind === "family" ? s.count : 0), 0);
    expect(total).toBe(32);
    expect(layerSpecs("die", chip("atmega328p")).some((s) => s.kind === "family" && s.family === "radio")).toBe(false);
  });

  it("the module, the can and the opened package show only their card", () => {
    for (const layer of ["module", "can", "open"]) expect(layerSpecs(layer, chip("esp32s3"))).toEqual([]);
  });
});
