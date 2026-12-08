import { type CheckResult, drcResult, ercResult } from "@/domain/pcb/report";

// The course's reference KiCad projects (packs/courses/pcb-v12/kicad, `make kicad-ref`): their
// views and the ERC/DRC reports KiCad wrote for them. Bundled with the app, so the reference page
// works without the API; the large files (GLB, ZIP, SVG) load only when shown.

const VIEWS = import.meta.glob<string>("../../../../../packs/courses/pcb-v12/kicad/*/views/*.{svg,glb,zip}", {
  eager: true,
  query: "?url",
  import: "default",
});
const ERC = import.meta.glob<Parameters<typeof ercResult>[0]>("../../../../../packs/courses/pcb-v12/kicad/*/views/erc.json", {
  eager: true,
  import: "default",
});
const DRC = import.meta.glob<Parameters<typeof drcResult>[0]>("../../../../../packs/courses/pcb-v12/kicad/*/views/drc.json", {
  eager: true,
  import: "default",
});

export const REFERENCE_PROJECTS = ["devkitc-shield", "devkitc-shield-drc-error"] as const;
export type ReferenceProject = (typeof REFERENCE_PROJECTS)[number];

const at = (project: string, file: string) => `../../../../../packs/courses/pcb-v12/kicad/${project}/views/${file}`;

export interface ReferenceViews {
  readonly schematic: string;
  readonly top: string;
  readonly bottom: string;
  readonly glb: string | undefined;
  readonly zip: string;
  readonly erc: CheckResult;
  readonly drc: CheckResult;
}

export function referenceViews(project: ReferenceProject): ReferenceViews {
  const need = (file: string) => {
    const u = VIEWS[at(project, file)];
    if (!u) throw new Error(`${project}: missing views/${file} (make kicad-ref)`);
    return u;
  };
  const erc = ERC[at(project, "erc.json")];
  const drc = DRC[at(project, "drc.json")];
  if (!erc || !drc) throw new Error(`${project}: missing reports (make kicad-ref)`);
  return {
    schematic: need("schematic.svg"),
    top: need("top.svg"),
    bottom: need("bottom.svg"),
    glb: VIEWS[at(project, "board.glb")],
    zip: need(`${project}.zip`),
    erc: ercResult(erc),
    drc: drcResult(drc),
  };
}
