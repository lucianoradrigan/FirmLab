// @vitest-environment node
import { describe, expect, it } from "vitest";
import { garble, int, mutate, pick, randomFrom } from "@firmlab/pack-schema/generated";
import { labAssembly } from "@/content/lab-assemblies";
import { benchContext, signalsOf } from "@/platform/bench-registry";
import { catalog } from "@/platform/module-registry";
import { exportProgress, importProgress, isProgressKey } from "@/platform/progress-file";
import { applyBench, benchChecks, benchPins } from "./bench/connect";
import { autoBench } from "./bench/layout";
import { uartPlans } from "./connections/uart-links";
import { checkProject, type Project, type ProjectState } from "./integration";
import { checkIot, describeIot } from "./iot";
import { linkBudgets } from "./iot-radio";
import { scenarioNetwork } from "./iot-scenarios";
import { layoutDiagram } from "./project-diagram";
import { projectFile, projectFileName, readProjectFile } from "./project-file";
import { checkWiring, describeProject, simulationOf } from "./project-wiring";
import { buildNetlist } from "./schematic/netlist";
import { referenceProjects } from "./schematic/reference";

// C2.6: damaged and hand-edited files. Reading one never throws, and a project that is accepted can be
// opened: everything the page works out from it is worked out here. FUZZ_CASES=100000 for a long run.
const CASES = Number(process.env.FUZZ_CASES ?? 2000);
const SEEDS = [1, 2, 3, 4];

const project = (id: string, state: ProjectState): Project => ({ schema: 4, id, name: id, created: "2026-12-24", updated: "2026-12-24", snapshots: [], ...state });
const PROJECTS: readonly Project[] = [
  ...referenceProjects(catalog).map((r) => project(r.id, r.state)),
  ...["COL-01", "UNO-05", "OBJ-07"].flatMap((id) => {
    const s = labAssembly(id);
    const ctx = s && benchContext(s, { breadboard: "protoboard-830" });
    return s ? [project(id, ctx ? { ...s, bench: autoBench(s, ctx, signalsOf) } : s)] : [];
  }),
  project("red", { boards: ["esp32-s3-devkitc1", "raspberry-pi-5"], links: [], increments: [], iot: scenarioNetwork.hidden() }),
];

/** What the project's page works out as soon as it opens. */
function open(p: Project): void {
  const names = { boardName: (b: string) => b, partName: (m: string) => m };
  describeProject(p.name, p, catalog, checkWiring(p, catalog));
  checkProject(p, (b) => b.startsWith("raspberry"));
  simulationOf(p, catalog);
  buildNetlist(p, catalog, names);
  layoutDiagram(p);
  uartPlans(p, catalog);
  if (p.iot) {
    checkIot(p.iot);
    describeIot(p.iot);
    for (const l of p.iot.links) linkBudgets(p.iot, l);
  }
  const ctx = benchContext(p, p.bench ?? { breadboard: "protoboard-830" });
  if (!ctx) return;
  const bench = p.bench ?? autoBench(p, ctx, signalsOf);
  benchPins(p, bench, ctx, signalsOf);
  benchChecks(p, bench, ctx, signalsOf);
  applyBench(p, bench, ctx, signalsOf);
}

describe("files with something wrong in them", () => {
  it.each(SEEDS)("a project file is read or refused, and what is read can be opened (seed %i)", (seed) => {
    const r = randomFrom(seed);
    let read = 0;
    for (let i = 0; i < CASES / SEEDS.length; i++) {
      const p = pick(r, PROJECTS);
      const text = r() < 0.7 ? JSON.stringify({ format: "firmlab-project", version: 1, project: mutate(r, p) }) : garble(r, projectFile(p));
      const result = readProjectFile(text, new Set());
      if (!result.ok) continue;
      read++;
      try {
        open(result.project);
        projectFileName(result.project);
        expect(readProjectFile(projectFile(result.project), new Set())).toEqual(result);
      } catch (e) {
        throw new Error(`seed ${seed}, case ${i}: ${text.slice(0, 20_000)}`, { cause: e });
      }
    }
    expect(read).toBeGreaterThan(CASES / SEEDS.length / 10);
  }, 60_000 + CASES);

  it("a progress file writes only its own keys, each one JSON", () => {
    const r = randomFrom(9);
    const file = { format: "firmlab-progress", version: 1, exported: "x", data: { "firmlab-projects": JSON.stringify(PROJECTS.slice(0, 1)), "esp-theme": '"dark"', "firmlab-server": '"https://x.example"' } };
    for (let i = 0; i < CASES; i++) {
      const kept = new Map<string, string>();
      const storage = { setItem: (k: string, v: string) => void kept.set(k, v), getItem: (k: string) => kept.get(k) ?? null, removeItem: (k: string) => void kept.delete(k), key: (n: number) => [...kept.keys()][n] ?? null, get length() { return kept.size; } } as unknown as Storage;
      importProgress(storage, int(r, 0, 1) ? JSON.stringify(mutate(r, file)) : garble(r, JSON.stringify(file)));
      for (const [k, v] of kept) {
        expect(isProgressKey(k), k).toBe(true);
        expect(() => { JSON.parse(v); }).not.toThrow();
      }
      expect(Object.keys(exportProgress(storage).data)).toHaveLength(kept.size);
    }
  }, 60_000 + CASES);
});
