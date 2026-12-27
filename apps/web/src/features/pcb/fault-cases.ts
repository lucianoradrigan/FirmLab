import type { FaultCases, FaultViews } from "@firmlab/pack-schema/fault-cases";
import { queryOptions } from "@tanstack/react-query";

// P8.6: the handbook's fifteen failure modes and eight diagnosis cases, each as two KiCad projects
// (packs/courses/pcb-v12/kicad/tutorials/find-the-fault). Text and index come in one chunk of their
// own; pictures and ZIPs are files, like the visual tutorials' (viewUrl).

/** Its folder among the tutorials. */
export const FAULTS_ID = "find-the-fault";

export const faultCasesQuery = queryOptions({
  queryKey: ["pcb", "faults"] as const,
  queryFn: async (): Promise<{ spec: FaultCases; views: FaultViews }> => {
    const [spec, views] = await Promise.all([
      import("../../../../../packs/courses/pcb-v12/kicad/tutorials/find-the-fault/cases.json"),
      import("../../../../../packs/courses/pcb-v12/kicad/tutorials/find-the-fault/views/index.json"),
    ]);
    return { spec: spec.default as unknown as FaultCases, views: views.default as unknown as FaultViews };
  },
  staleTime: "static",
});
