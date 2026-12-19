// @vitest-environment node
import { describe, expect, it } from "vitest";
import { bandsOf, ohmsText } from "./bands";

describe("a resistor's colour bands (28.1.2)", () => {
  it.each([
    [220, ["red", "red", "brown", "gold"]],
    [330, ["orange", "orange", "brown", "gold"]],
    [1000, ["brown", "black", "red", "gold"]],
    [4700, ["yellow", "violet", "red", "gold"]],
    [10_000, ["brown", "black", "orange", "gold"]],
    [100_000, ["brown", "black", "yellow", "gold"]],
    [10, ["brown", "black", "black", "gold"]],
    [4.7, ["yellow", "violet", "gold", "gold"]],
  ])("%d Ω", (ohms, bands) => {
    expect(bandsOf(ohms)).toEqual(bands);
  });
  it("no code below 1 Ω", () => expect(bandsOf(0)).toBeNull());
  it("the value as people write it", () => {
    expect(ohmsText(220, "es")).toBe("220 Ω");
    expect(ohmsText(4700, "es")).toBe("4,7 kΩ");
    expect(ohmsText(10_000, "en")).toBe("10 kΩ");
  });
});
