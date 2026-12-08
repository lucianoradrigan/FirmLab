import { describe, expect, it } from "vitest";
import { easeInOut, span } from "./scroll-progress";

describe("easeInOut and span", () => {
  it("eases from 0 to 1 through the middle", () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(0.5)).toBe(0.5);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(2)).toBe(1);
  });

  it("measures a part of the motion", () => {
    expect(span(1.5, 1, 2)).toBe(0.5);
    expect(span(0, 1, 2)).toBe(0);
    expect(span(3, 1, 2)).toBe(1);
    expect(span(2, 2, 2)).toBe(1);
  });
});
