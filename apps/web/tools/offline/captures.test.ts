import { describe, expect, it } from "vitest";
import { chunkFileNames, neededButNotSaved } from "./captures";

describe("the sensors' captures and the offline copy", () => {
  it("only a pack's data.csv is named as a capture", () => {
    expect(chunkFileNames({ facadeModuleId: "/repo/packs/sensors/bme688/capturas/reposo/s01/data.csv?raw" })).toBe("assets/capture-[hash].js");
    for (const id of ["/repo/apps/web/src/features/theory/data.ts", "/repo/apps/web/src/mydata.csv.ts", null])
      expect(chunkFileNames({ facadeModuleId: id })).toBe("assets/[name]-[hash].js");
  });

  it("only a chunk made of the KiCad viewer alone is named as the viewer", () => {
    const viewer = "/repo/node_modules/.pnpm/x/node_modules/@wayrisignals/kicad-webview/dist/lite/chunks/pcb.js";
    expect(chunkFileNames({ facadeModuleId: null, moduleIds: [viewer] })).toBe("assets/kicad-viewer-[hash].js");
    expect(chunkFileNames({ facadeModuleId: null, moduleIds: [viewer, "/repo/apps/web/src/a.ts"] })).toBe("assets/[name]-[hash].js");
    expect(neededButNotSaved([{ fileName: "assets/index-1.js", imports: ["assets/kicad-viewer-1.js"], isEntry: true }])).toEqual(["assets/kicad-viewer-1.js"]);
  });

  it("finds a capture the first page imports, however far, and not one loaded later", () => {
    const chunk = (fileName: string, imports: string[] = [], isEntry = false) => ({ fileName, imports, isEntry });
    const later = [chunk("assets/index-1.js", ["assets/theory-1.js"], true), chunk("assets/theory-1.js", ["assets/data-1.js"]), chunk("assets/data-1.js"), chunk("assets/capture-1.js")];
    expect(neededButNotSaved(later)).toEqual([]);
    expect(neededButNotSaved([...later, chunk("assets/index-2.js", ["assets/x.js"], true), chunk("assets/x.js", ["assets/capture-1.js"])])).toEqual(["assets/capture-1.js"]);
  });
});
