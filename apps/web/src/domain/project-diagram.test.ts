import { describe, expect, it } from "vitest";
import { layoutDiagram } from "./project-diagram";

describe("the project diagram", () => {
  it("puts boards in a row, parts under their board and links above", () => {
    const d = layoutDiagram({
      boards: ["a", "b"],
      links: [{ from: "a", to: "b", bus: "uart" }],
      increments: [],
      parts: [
        { id: "p1", module: "led", board: "a", pins: {} },
        { id: "p2", module: "button", board: "a", pins: {} },
        { id: "p3", module: "led", board: "zzz", pins: {} },
      ],
    });
    const [a, b] = d.boards;
    expect(a && b && b.x > a.x + a.w && a.y === b.y).toBe(true);
    expect(d.parts.map((p) => p.id)).toEqual(["p1", "p2"]);
    const [p1, p2] = d.parts;
    expect(a && p1 && p2 && p1.y > a.y + a.h && p2.y > p1.y + p1.h).toBe(true);
    expect(d.links).toHaveLength(1);
    expect(d.links[0] && a && d.links[0].ly < a.y).toBe(true);
    expect(d.links[0]?.ly).toBeGreaterThan(0);
    expect(d.width).toBeGreaterThanOrEqual((b?.x ?? 0) + (b?.w ?? 0));
  });

  it("draws an empty project as an empty canvas", () => {
    const d = layoutDiagram({ boards: [], links: [], increments: [] });
    expect(d.boards).toEqual([]);
    expect(d.width).toBeGreaterThan(0);
  });
});
