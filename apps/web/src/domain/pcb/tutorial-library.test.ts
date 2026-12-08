import type { Block } from "@embedded-ia/pack-schema/theory";
import { describe, expect, it } from "vitest";
import {
  estimateMinutes,
  filterLibrary,
  procedureTitle,
  progressOf,
  screenIndex,
  splitStep,
  stepperScreens,
  tutorialLevel,
} from "./tutorial-library";
import { tutorialParts } from "./tutorials";

const p = (v: string): Block => ({ t: "p", c: [{ t: "text", v }] });
const h = (v: string): Block => ({ t: "h", level: 1, c: [{ t: "text", v }] });
const level: Block = { t: "p", c: [{ t: "i", c: [{ t: "b", c: [{ t: "text", v: "INTERMEDIATE" }] }] }] };

const blocks: Block[] = [
  level,
  h("1. Objective"),
  p("Make a schematic."),
  h("2. Step-by-step in KiCad"),
  { t: "list", ordered: true, items: [[p("Open KiCad.")], [p("Add a sheet.")]] },
  h("3. Why"),
  p("Because."),
  { t: "box", kind: "checkdesign", title: [{ t: "text", v: "Check your design" }], c: [p("ERC is clean.")] },
];

describe("tutorial library", () => {
  it("reads the level the handbook opens with", () => {
    expect(tutorialLevel(blocks)).toBe("intermediate");
    expect(tutorialLevel([p("Plain text")])).toBeUndefined();
  });

  it("splits a tutorial into overview, one screen per step, reading and check", () => {
    const parts = tutorialParts(blocks);
    const screens = stepperScreens("u", parts);
    expect(screens.map((s) => s.kind)).toEqual(["overview", "step", "step", "reading", "check"]);
    const overview = screens[0];
    // The level line becomes a badge and the procedure's heading moves to its steps.
    expect(overview?.kind === "overview" && overview.blocks).toEqual([h("1. Objective"), p("Make a schematic.")]);
    const step = screens[2];
    expect(step?.kind === "step" && [step.key, step.number, step.of]).toEqual(["u:s0-1", 2, 2]);
    expect(screens[4]?.kind === "check" && screens[4].key).toBe("u:check");
    expect(procedureTitle(parts, "s0")).toBe("Step-by-step in KiCad");
  });

  it("folds a long step after its first sentence", () => {
    const long = `${"Route the differential pair first".padEnd(80, ".")} then check skew. ${"x".repeat(300)}`;
    const { lead, more } = splitStep([p(long)]);
    expect(lead).toHaveLength(1);
    expect(more).toHaveLength(1);
    expect(splitStep([p("Short.")]).more).toEqual([]);
    expect(splitStep([p("One."), p("Two.")]).more).toEqual([p("Two.")]);
  });

  it("estimates time, progress, filters and the step in the URL", () => {
    expect(estimateMinutes(10, "intermediate")).toBe(50);
    expect(estimateMinutes(10, "advanced")).toBe(75);
    expect(progressOf(0, 5)).toBe("new");
    expect(progressOf(2, 5)).toBe("started");
    expect(progressOf(5, 5)).toBe("done");
    const items = [
      { id: "a", title: "USB 2.0 differential routing", n: "14.17", group: "signal", level: "advanced" as const, progress: "new" as const },
      { id: "b", title: "Verified Gerber release", n: "10.18", group: "verification", level: "intermediate" as const, progress: "done" as const },
    ];
    const all = { query: "", group: "all", level: "all", progress: "all" } as const;
    expect(filterLibrary(items, { ...all, query: "gérber" }).map((i) => i.id)).toEqual(["b"]);
    expect(filterLibrary(items, { ...all, query: "14.17" }).map((i) => i.id)).toEqual(["a"]);
    expect(filterLibrary(items, { ...all, group: "signal", progress: "done" })).toEqual([]);
    expect(screenIndex("3", 5)).toBe(2);
    expect(screenIndex("99", 5)).toBe(4);
    expect(screenIndex(null, 5)).toBe(0);
    expect(screenIndex("x", 5)).toBe(0);
  });
});
