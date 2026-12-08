import { describe, expect, it } from "vitest";
import { filterFromParams, NO_FILTER, paramsOf, resumeTutorial, topicHref, topicProgress } from "./library-view";

const GROUPS = ["basics", "power", "signal"] as const;

describe("the library's filter in the URL (Etapa 15.2)", () => {
  it("reads a topic, level, progress and search, and round-trips them", () => {
    const filter = filterFromParams(new URLSearchParams("group=power&level=basic&progress=started&q=gerber"), GROUPS);
    expect(filter).toEqual({ group: "power", level: "basic", progress: "started", query: "gerber" });
    expect(filterFromParams(paramsOf(filter), GROUPS)).toEqual(filter);
  });

  it("treats an unknown or missing value as all", () => {
    expect(filterFromParams(new URLSearchParams("group=cooking&level=expert"), GROUPS)).toEqual(NO_FILTER);
    expect(paramsOf(NO_FILTER).toString()).toBe("");
  });

  it("links each station of the route to the library filtered by its topic", () => {
    expect(topicHref("power")).toBe("/pcb/tutorials?group=power");
  });
});

describe("progress per topic", () => {
  const items = [
    { id: "a", group: "basics", done: 4, total: 4 },
    { id: "b", group: "basics", done: 1, total: 4 },
    { id: "c", group: "power", done: 0, total: 6 },
    { id: "d", group: "signal", done: 9, total: 6 },
  ];

  it("counts tutorials, finished and begun, and the share of steps ticked", () => {
    const [basics, power, signal] = topicProgress(items, GROUPS);
    expect(basics).toEqual({ group: "basics", tutorials: 2, finished: 1, started: 1, share: 5 / 8 });
    expect(power).toEqual({ group: "power", tutorials: 1, finished: 0, started: 0, share: 0 });
    // A stale tick (a step the handbook no longer has) never pushes a topic past 100 %.
    expect(signal?.share).toBe(1);
  });

  it("is empty, not undefined, for a topic without tutorials", () => {
    expect(topicProgress([], ["basics"])).toEqual([{ group: "basics", tutorials: 0, finished: 0, started: 0, share: 0 }]);
  });

  it("resumes the tutorial last ticked, else the first begun, else none", () => {
    expect(resumeTutorial(items, "b")?.id).toBe("b");
    expect(resumeTutorial(items, "a")?.id).toBe("b");
    expect(resumeTutorial(items, null)?.id).toBe("b");
    expect(resumeTutorial(items.filter((i) => i.id !== "b"), null)).toBeNull();
  });
});
