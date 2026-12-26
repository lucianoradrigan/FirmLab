import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TutorialStepsSchema, TutorialViewsSchema } from "./tutorial-steps.ts";

// The visual KiCad tutorials on disk. A step without its picture, its text in both languages or its
// project fails here; what KiCad reported for each project is compared with what the step announces.

const COURSE = fileURLToPath(new URL("../../../packs/courses/pcb-v12/", import.meta.url));
const DIR = join(COURSE, "kicad/tutorials");
const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const tutorials = readdirSync(DIR).filter((d) => existsSync(join(DIR, d, "steps.json")));
const ui = json(join(DIR, "kicad-ui.json")) as Record<string, string>;

describe("visual tutorials", () => {
  it("exist", () => expect(tutorials).toContain("drc-walkthrough"));

  describe.each(tutorials)("%s", (id) => {
    const steps = TutorialStepsSchema.parse(json(join(DIR, id, "steps.json")));
    const views = TutorialViewsSchema.parse(json(join(DIR, id, "views/index.json")));
    const file = (name: string) => join(DIR, id, "views", name);

    it("has one illustrated step for each step of the handbook", () => {
      const unit = json(join(COURSE, "theory/units", `${steps.tutorial}.json`)) as { blocks: { t: string; ordered?: boolean; items?: unknown[] }[] };
      const lists = unit.blocks.filter((b, i) => b.t === "list" && b.ordered && unit.blocks[i - 1]?.t === "h");
      const keys = lists.flatMap((l, n) => (l.items ?? []).map((_, i) => `s${n}-${i}`));
      expect(Object.keys(steps.steps).sort()).toEqual(keys.sort());
    });

    it("has every picture and project on disk, and none left over", () => {
      const names = [
        ...Object.values(views.states).map((s) => s.zip),
        ...Object.values(views.steps).flatMap((s) =>
          [s.picture, s.also].flatMap((p) => [p?.after, p?.before]).flatMap((shown) => [shown?.wide.src, shown?.phone?.src]),
        ),
      ].filter((n) => n !== undefined);
      expect(names.filter((n) => !existsSync(file(n)))).toEqual([]);
      expect(readdirSync(file(".")).filter((f) => f !== "index.json" && !names.includes(f))).toEqual([]);
      for (const n of names) if (!n.endsWith(".zip")) expect(statSync(file(n)).size, n).toBeLessThanOrEqual(150 * 1024);
    });

    it("shows what its steps describe", () => {
      for (const [key, step] of Object.entries(steps.steps)) {
        for (const part of ["picture", "also"] as const) {
          expect(views.steps[key]?.[part] !== undefined, `${key} ${part}`).toBe(step[part] !== undefined);
          expect(views.steps[key]?.[part]?.marks.length, `${key} ${part}`).toBe(step[part]?.marks.length);
        }
      }
      expect(Object.keys(views.states)).toEqual(Object.keys(steps.states));
    });

    it("announces the findings KiCad gave", () => {
      for (const [name, state] of Object.entries(steps.states)) {
        const found = views.states[name];
        if (state.erc) expect(found?.erc, `${name} ERC`).toBe(state.erc.length);
        if (state.drc) expect(found?.drc, `${name} DRC`).toBe(state.drc.length);
      }
    });

    it("names menus that KiCad 10 has in both languages", () => {
      const used = Object.values(steps.steps).flatMap((s) => s.path ?? []);
      expect(used.filter((p) => !(p in ui))).toEqual([]);
    });
  });

  it("rejects a step without Spanish, with a long instruction or with a state nobody wrote", () => {
    const good = json(join(DIR, "drc-walkthrough/steps.json")) as { steps: Record<string, { do: { en: string; es?: string }; state: string }> };
    const broken = (change: (s: { do: { en: string; es?: string }; state: string }) => void) => {
      const copy = structuredClone(good);
      const first = copy.steps["s0-0"];
      if (first) change(first);
      return TutorialStepsSchema.safeParse(copy).success;
    };
    expect(broken(() => undefined)).toBe(true);
    expect(broken((s) => delete s.do.es)).toBe(false);
    expect(broken((s) => (s.do.en = "word ".repeat(41)))).toBe(false);
    expect(broken((s) => (s.state = "nowhere"))).toBe(false);
  });
});
