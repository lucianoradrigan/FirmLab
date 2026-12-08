import { describe, expect, it } from "vitest";
import { mapOutline, normalise } from "./outline";

describe("mapOutline", () => {
  const index = {
    groups: [
      { id: "g1", title: "Your First PCB in KiCad", units: [{ id: "g1-intro", title: "Your First PCB in KiCad" }, { id: "s1", title: "Step 1: create the project" }] },
      { id: "g2", title: "Routing", units: [{ id: "intro2", title: "Introduction" }, { id: "s2", title: "The 0 Ω resistor" }] },
    ],
  };
  it("finds units by title in reading order and places chapter intros on the chapter page", () => {
    const outline = [
      { title: "Your First PCB in KiCad", level: 0, page: 10 },
      { title: "Step 1 — Create the project", level: 1, page: 11, top: 500 },
      { title: "Routing", level: 0, page: 20 },
      { title: "Introduction", level: 1, page: 21 },
    ];
    const { pages, missing } = mapOutline(index, outline);
    expect(pages).toMatchObject({ g1: [10, null], "g1-intro": [10, null], s1: [11, 500], g2: [20, null], intro2: [21, null], s2: [21, null] });
    expect(missing).toEqual(["s2"]);
  });
  it("compares letters and digits only", () => {
    expect(normalise("Step 1 — Create the “project”")).toBe("step1createtheproject");
  });
});
