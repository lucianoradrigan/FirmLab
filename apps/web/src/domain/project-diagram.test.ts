import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import { EXAMPLES } from "./codegen/examples";
import { mcuPinOf } from "./project-wiring";
import { branchText, diagramConnections, layoutDiagram } from "./project-diagram";
import { buildNetlist } from "./schematic/netlist";

describe("the project diagram", () => {
  it("puts boards in a row, links above, and each part on its own branch off its board's rail", () => {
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
    // Etapa 26.1: no chain: every branch starts on the rail, at the same x.
    const starts = d.wires.map((w) => /^M (\S+)/.exec(w.d)?.[1]);
    expect(new Set(starts).size).toBe(1);
    expect(d.rails).toHaveLength(1);
    expect(d.links).toHaveLength(1);
    expect(d.links[0] && a && d.links[0].ly < a.y).toBe(true);
    expect(d.links[0]?.ly).toBeGreaterThan(0);
    expect(d.width).toBeGreaterThanOrEqual((b?.x ?? 0) + (b?.w ?? 0));
  });

  it("writes each part's pins from the netlist, groups the parts by bus, and leaves room for the whole text", () => {
    const ex = EXAMPLES["esp32"];
    if (!ex) throw new Error("example");
    const n = buildNetlist(ex.state, catalog, { boardName: (b) => b, partName: (m) => m });
    const conn = diagramConnections(ex.state, n, (_, pin) => mcuPinOf(pin));
    const bme = conn.get("p4");
    expect(bme?.bus).toBe("i2c");
    expect(branchText(bme)).toBe("SDA→GPIO8 · SCL→GPIO9");
    expect(bme?.volts).toBe(3.3);
    expect(branchText(conn.get("p1"))).toBe("ANODE→GPIO4");
    const d = layoutDiagram(ex.state, conn);
    // The I²C parts come first.
    expect(d.parts.slice(0, 2).map((p) => p.id).sort()).toEqual(["p4", "p5"]);
    for (const w of d.wires) {
      const part = d.parts.find((p) => p.id === w.part);
      expect(part && w.lx + w.text.length * 6.8 <= part.x).toBe(true);
    }
  });

  it("draws an empty project as an empty canvas", () => {
    const d = layoutDiagram({ boards: [], links: [], increments: [] });
    expect(d.boards).toEqual([]);
    expect(d.width).toBeGreaterThan(0);
  });
});
