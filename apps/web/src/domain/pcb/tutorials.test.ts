import type { CourseIndex, Unit } from "@firmlab/pack-schema/theory";
import { describe, expect, it } from "vitest";
import index from "../../../../../packs/courses/pcb-v12/theory/index.json";
import { tallyTicks, tutorialKeys, tutorialParts, tutorialsOf } from "./tutorials";

const UNITS = import.meta.glob<Unit>("../../../../../packs/courses/pcb-v12/theory/units/*.json", {
  eager: true,
  import: "default",
});
const unit = (id: string) => UNITS[`../../../../../packs/courses/pcb-v12/theory/units/${id}.json`]!;
// One per file in packs/courses/pcb-v12/source/chapters/tutorials (but the shared format file).
const TUTORIAL_FILES = import.meta.glob("../../../../../packs/courses/pcb-v12/source/chapters/tutorials/[0-9]*.tex");

describe("PCB tutorials", () => {
  const tutorials = tutorialsOf(index as CourseIndex);

  it("finds the handbook's 16 guided tutorials, in book order", () => {
    expect(Object.keys(TUTORIAL_FILES)).toHaveLength(16);
    expect(tutorials).toHaveLength(16);
    expect(tutorials.map((t) => t.kind).filter((k) => k !== "tutorial")).toEqual(["laboratory", "laboratory", "laboratory", "challenge"]);
    expect(tutorials[0]?.short).toBe("A hierarchical sensor-node schematic");
    // Titles show their TeX as text.
    expect(tutorials.find((t) => t.n === "8.8")?.short).toBe("I²C pull-ups, connector ESD and placement");
  });

  it("gives every tutorial steps to tick and a design check", () => {
    for (const t of tutorials) {
      const parts = tutorialParts(unit(t.unit.id).blocks);
      expect(parts.some((p) => p.kind === "steps"), t.unit.id).toBe(true);
      expect(parts.filter((p) => p.kind === "check"), t.unit.id).toHaveLength(1);
      // Nothing is lost: every block is shown, as text, steps or the check.
      const shown = parts.reduce((n, p) => n + (p.kind === "blocks" ? p.blocks.length : 1), 0);
      expect(shown).toBe(unit(t.unit.id).blocks.length);
    }
  });

  it("counts ticks per step and the check", () => {
    const id = "guided-kicad-mini-tutorial-i-2c-pull-ups-connector-esd-and";
    const keys = tutorialKeys(id, tutorialParts(unit(id).blocks));
    expect(keys).toHaveLength(8 + 1);
    expect(tallyTicks(keys, { [`${id}:s0-0`]: true, [`${id}:check`]: true, other: true })).toEqual({ done: 2, total: 9 });
  });
});
