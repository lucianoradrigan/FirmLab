import { describe, expect, it } from "vitest";
import { chunkFileNames, neededButNotSaved } from "./captures";

describe("the sensors' captures and the offline copy", () => {
  it("only a pack's data.csv is named as a capture", () => {
    expect(chunkFileNames({ facadeModuleId: "/repo/packs/sensors/bme688/capturas/reposo/s01/data.csv?raw" })).toBe("assets/capture-[hash].js");
    for (const id of ["/repo/apps/web/src/features/theory/data.ts", "/repo/apps/web/src/mydata.csv.ts", null])
      expect(chunkFileNames({ facadeModuleId: id })).toBe("assets/[name]-[hash].js");
  });

  it("finds a capture the first page imports, however far, and not one loaded later", () => {
    const chunk = (fileName: string, imports: string[] = [], isEntry = false) => ({ fileName, imports, isEntry });
    const later = [chunk("assets/index-1.js", ["assets/theory-1.js"], true), chunk("assets/theory-1.js", ["assets/data-1.js"]), chunk("assets/data-1.js"), chunk("assets/capture-1.js")];
    expect(neededButNotSaved(later)).toEqual([]);
    expect(neededButNotSaved([...later, chunk("assets/index-2.js", ["assets/x.js"], true), chunk("assets/x.js", ["assets/capture-1.js"])])).toEqual(["assets/capture-1.js"]);
  });
});
