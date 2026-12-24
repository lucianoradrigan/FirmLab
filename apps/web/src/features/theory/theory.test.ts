import type { Block, Inline, Unit } from "@firmlab/pack-schema/theory";
import { TheoryMapSchema } from "@firmlab/pack-schema/theory";
import katex from "katex";
import { describe, expect, it } from "vitest";
import { KIT_ITEMS } from "@/content/kit";
import { findTrack, trackOfLesson } from "@/content/tracks";
import { getBoard } from "@/platform/board-registry";
import { COURSE_IDS, hasUnit, locate, minutesOf } from "./data";
import { THEORY_MAP, theoryOfLesson } from "./theory-map";

const UNITS = import.meta.glob<Unit>("../../../../../packs/courses/*/theory/units/*.json", {
  eager: true,
  import: "default",
});

function* maths(blocks: readonly Block[]): Generator<{ tex: string; display: boolean }> {
  const inline = function* (xs: readonly Inline[]): Generator<{ tex: string; display: boolean }> {
    for (const i of xs) {
      if (i.t === "math") yield { tex: i.v, display: false };
      if ("c" in i) yield* inline(i.c);
    }
  };
  for (const b of blocks) {
    if (b.t === "math") yield { tex: b.v, display: true };
    if (b.t === "p" || b.t === "h") yield* inline(b.c);
    if (b.t === "box") yield* maths(b.c);
    if (b.t === "quote") yield* maths(b.c);
    if (b.t === "list") for (const it of b.items) yield* maths(it);
    if (b.t === "fig" && b.caption) yield* inline(b.caption);
    if (b.t === "table") {
      if (b.caption) yield* inline(b.caption);
      for (const row of [...b.head, ...b.rows]) for (const cell of row) yield* maths(cell.c);
    }
  }
}

describe("theory map", () => {
  it("is valid and names only real units, labs, boards and kit parts", () => {
    TheoryMapSchema.parse(THEORY_MAP);
    const kit = new Set<string>(KIT_ITEMS.map((k) => k.id));
    for (const link of THEORY_MAP.links) {
      expect(hasUnit(link.course, link.unit), `${link.course}/${link.unit}`).toBe(true);
      for (const id of link.lessons ?? []) expect(trackOfLesson(id), `lesson ${id}`).toBeDefined();
      for (const id of link.boards ?? []) expect(getBoard(id), `board ${id}`).toBeDefined();
      for (const id of link.parts ?? []) expect(kit.has(id), `part ${id}`).toBe(true);
    }
  });

  /** Línea T: labs in those tracks that the handbooks do not have, so there is no section to give. */
  const NOT_IN_A_HANDBOOK = new Set(["FOC-01", "ST-27"]);

  it("gives every handbook lab its own section", () => {
    for (const id of [...(findTrack("idf")?.lessonIds ?? []), ...(findTrack("stm32")?.lessonIds ?? [])]) {
      if (NOT_IN_A_HANDBOOK.has(id)) continue;
      const own = theoryOfLesson(id).some((l) => l.unit.startsWith(`${id.toLowerCase()}-`));
      expect(own, id).toBe(true);
    }
  });
});

describe("theory data", () => {
  it("lists both handbooks", () => {
    expect(COURSE_IDS).toEqual(["firmware-v9", "pcb-v12"]);
  });

  it("finds a unit's neighbours across groups", () => {
    const index = {
      id: "c",
      title: "C",
      subtitle: "",
      edition: "1",
      language: "en",
      stats: { sectioning: 0, figures: 0, tikz: 0, excluded: 0, equations: 0, tables: 0, code: 0 },
      groups: [
        { id: "a", title: "A", units: [{ id: "a1", title: "A1", words: 1, headings: 0 }] },
        { id: "b", title: "B", units: [{ id: "b1", title: "B1", words: 1, headings: 0 }] },
      ],
    };
    expect(locate(index, "a1")?.next?.id).toBe("b1");
    expect(locate(index, "b1")?.previous?.id).toBe("a1");
    expect(locate(index, "zz")).toBeNull();
    expect(minutesOf(0)).toBe(1);
    expect(minutesOf(1000)).toBe(5);
  });

  it("typesets every equation of both handbooks with KaTeX", () => {
    const failures: string[] = [];
    let n = 0;
    for (const unit of Object.values(UNITS)) {
      for (const { tex, display } of maths(unit.blocks)) {
        n++;
        try {
          katex.renderToString(tex, { displayMode: display, throwOnError: true, strict: "ignore" });
        } catch (e) {
          failures.push(`${unit.course}/${unit.id}: ${tex.slice(0, 80)} → ${String(e).slice(0, 120)}`);
        }
      }
    }
    expect(n).toBeGreaterThan(1000);
    expect(failures).toEqual([]);
  });
});
