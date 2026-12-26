import { describe, expect, it } from "vitest";
import { GUIDES, guideState } from "@/features/integration/guides";
import { checkWiring, severityOf } from "@/domain/project-wiring";
import { layoutSchematic } from "@/domain/schematic/layout";
import { buildNetlist } from "@/domain/schematic/netlist";
import { sheetQuality } from "@/domain/schematic/quality";
import { catalog } from "@/platform/module-registry";
import { LAB_ASSEMBLY_IDS, LABS_WITHOUT_ASSEMBLY, labAssembly } from "./lab-assemblies";

const net = (s: Parameters<typeof buildNetlist>[0]) => buildNetlist(s, catalog, { boardName: (b) => b, partName: (m) => m });

describe("the labs' assemblies (Etapa 26.5)", () => {
  it("declares SEN, OBJ and COL", () => {
    for (const prefix of ["SEN-", "OBJ-", "COL-"]) expect(LAB_ASSEMBLY_IDS.filter((id) => id.startsWith(prefix)).length).toBeGreaterThanOrEqual(6);
  });

  const all = [...LAB_ASSEMBLY_IDS.map((id) => [id, labAssembly(id)] as const), ...GUIDES.map((g) => [g.id, guideState(g, () => "")] as const)];
  it.each(all)("%s: wired without errors, and its schematic passes the quality checks", (_, state) => {
    if (!state) throw new Error("no assembly");
    const errors = checkWiring(state, catalog).filter((w) => severityOf(w) === "error");
    expect(errors).toEqual([]);
    const n = net(state);
    expect(n.components.length).toBeGreaterThan(0);
    const q = sheetQuality(layoutSchematic(n, { title: { title: "lab", date: "d", rev: "1" } }));
    expect(q).toEqual({ overlaps: [], coveredTexts: [], crossings: 0, offGrid: [], outside: [] });
  });
});

describe("the labs still without an assembly (Etapa 26.5)", () => {
  it("are exactly the ones listed, so the docs stay true", async () => {
    const tracks = await Promise.all([
      import("./lessons/intro").then((m) => m.introLessons),
      import("./lessons/display").then((m) => m.displayLessons),
      import("./lessons/wifi").then((m) => m.wifiLessons),
      import("./lessons/rfid").then((m) => m.rfidLessons),
      import("./lessons/sensors").then((m) => m.sensorLessons),
      import("./lessons/iot").then((m) => m.iotLessons),
      import("./lessons/ble").then((m) => m.bleLessons),
      import("./lessons/sound").then((m) => m.soundLessons),
      import("./lessons/stm32").then((m) => m.stm32Lessons),
      import("./lessons/idf").then((m) => m.idfLessons),
      import("./lessons/rpi").then((m) => m.rpiLessons),
      import("./lessons/arduino").then((m) => m.arduinoLessons),
      import("./lessons/power").then((m) => m.powerLessons),
    ]);
    const lessons = tracks.flat().filter((l) => l.kind === "lesson");
    const wired = lessons.filter((l) => "wiring" in l && !!l.wiring).map((l) => l.id);
    expect(wired.filter((id) => !LAB_ASSEMBLY_IDS.includes(id))).toEqual(LABS_WITHOUT_ASSEMBLY);
  });
});
