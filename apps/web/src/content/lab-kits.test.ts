import { readFileSync } from "node:fs";
import { LabKitSchema } from "@firmlab/pack-schema/lab-kit";
import { describe, expect, it } from "vitest";
import { evidenceLines, faulty, parseCsv, points } from "@/domain/lab-kit";
import { hasIdf, KIT_IDS, loadIdf, loadKit, loadKitSource } from "@/platform/lab-kits";
import { LAB_CIRCUITS } from "./lab-circuits";
import { labAssembly } from "./lab-assemblies";
import { TRACKS } from "./tracks";

// Línea P, P6: the 33 kits against their schema, their data and the programs they break.
// The tests run in apps/web.
const inRepo = (file: string) => readFileSync(`../../${file}`, "utf8");
const range = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}-${String(i + 1).padStart(2, "0")}`);

describe("the labs' kits", () => {
  it("are those of the module, power, sensor and systems labs, each in a track", () => {
    expect([...KIT_IDS].sort()).toEqual([...range("MOD", 4), ...range("POT", 10), ...range("SEN", 6), ...range("SYS", 13)]);
    const lessons = new Set(TRACKS.flatMap((track) => track.lessonIds));
    expect(KIT_IDS.filter((id) => !lessons.has(id))).toEqual([]);
  });

  it.each([...KIT_IDS])("%s: complete, in both languages, with its data and its fault", async (id) => {
    const { kit, csv, evidence } = await loadKit(id);
    expect(LabKitSchema.parse(kit).id).toBe(id);
    expect(kit.review).toBe("pending");

    const table = parseCsv(csv);
    expect(table.head).toEqual(kit.data.columns.map((c) => c.id));
    // One axis: what is drawn together has one unit, and enough points to be a curve.
    const drawn = kit.data.columns.filter((c) => kit.data.y.includes(c.id));
    expect(drawn).toHaveLength(kit.data.y.length);
    expect(new Set(drawn.map((c) => c.unit)).size).toBeLessThanOrEqual(1);
    for (const y of kit.data.y) expect(points(table, kit.data.x, y).length, y).toBeGreaterThanOrEqual(5);

    const source = await loadKitSource(kit.fault.file);
    expect(source).toBe(inRepo(kit.fault.file));
    expect(faulty(source, kit.fault)).not.toBe(source);

    const lines = evidenceLines(evidence, "en");
    expect(lines.some((l) => !l.note)).toBe(true);
    // Notes are bilingual; nothing of the reader's language is left out.
    for (const line of evidence.split("\n")) if (line.startsWith("# ")) expect(line, line).toContain(" | ");
  });

  it("say where the parts are: a schematic, an assembly or their own list", async () => {
    for (const id of KIT_IDS) {
      const { kit } = await loadKit(id);
      expect(Boolean(LAB_CIRCUITS[id] ?? labAssembly(id)) || kit.materials.length > 0, id).toBe(true);
    }
  });

  it("bring the same program for ESP-IDF in the module and power labs", async () => {
    for (const id of KIT_IDS) expect(hasIdf(id), id).toBe(/^(MOD|POT)/.test(id));
    const files = await loadIdf("POT-03");
    expect(Object.keys(files).sort()).toEqual(["CMakeLists.txt", "main/CMakeLists.txt", "main/main.c", "sdkconfig.defaults"]);
    expect(files["main/main.c"]).toBe(inRepo("packs/firmware/esp-idf/labs/POT-03/main/main.c"));
  });
});
