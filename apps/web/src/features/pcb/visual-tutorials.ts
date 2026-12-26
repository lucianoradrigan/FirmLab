import type { TutorialSteps, TutorialViews } from "@firmlab/pack-schema/tutorial-steps";
import { queryOptions } from "@tanstack/react-query";
import kicadUi from "../../../../../packs/courses/pcb-v12/kicad/tutorials/kicad-ui.json";

// The visual tutorials (packs/courses/pcb-v12/kicad/tutorials/<id>/steps.json, `make tutorial-steps`):
// what each step says and shows, and the pictures and projects KiCad gave for it. Each tutorial's
// text is its own chunk; its pictures and ZIPs are files, asked for when they are shown.

const BASE = "../../../../../packs/courses/pcb-v12/kicad/tutorials/";
const STEPS = import.meta.glob<TutorialSteps>("../../../../../packs/courses/pcb-v12/kicad/tutorials/*/steps.json", { import: "default" });
const VIEWS = import.meta.glob<TutorialViews>("../../../../../packs/courses/pcb-v12/kicad/tutorials/*/views/index.json", { import: "default" });
const FILES = import.meta.glob<string>("../../../../../packs/courses/pcb-v12/kicad/tutorials/*/views/*.{webp,svg,zip}", {
  eager: true,
  query: "?url&no-inline",
  import: "default",
});

export interface VisualTutorial {
  readonly id: string;
  readonly steps: TutorialSteps;
  readonly views: TutorialViews;
}

/** The ids with steps on disk. */
export const VISUAL_IDS: readonly string[] = Object.keys(STEPS)
  .map((path) => path.slice(BASE.length).split("/")[0] ?? "")
  .sort();

export const visualTutorialQuery = (id: string | undefined) =>
  queryOptions({
    queryKey: ["pcb", "visual", id ?? "none"] as const,
    queryFn: async (): Promise<VisualTutorial | null> => {
      const steps = STEPS[`${BASE}${id}/steps.json`];
      const views = VIEWS[`${BASE}${id}/views/index.json`];
      if (!id || !steps || !views) return null;
      return { id, steps: await steps(), views: await views() };
    },
    staleTime: "static",
  });

/** The address of one of a tutorial's files. */
export function viewUrl(id: string, file: string): string {
  const url = FILES[`${BASE}${id}/views/${file}`];
  if (!url) throw new Error(`${id}: missing views/${file} (make tutorial-steps TUTORIAL=${id})`);
  return url;
}

/** KiCad's own Spanish for a menu, page or button. */
export const spanishUi = (name: string): string => (kicadUi as Readonly<Record<string, string>>)[name] ?? name;
