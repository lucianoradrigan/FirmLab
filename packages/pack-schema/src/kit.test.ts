import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { kitToBoard, validateKit } from "./kit.ts";
import { type McuPack, McuPackSchema } from "./mcu.ts";

// The shared cases (fixtures/kit-cases.json) on top of the template kit; apps/api runs the same.
const packs = new URL("../../../packs/", import.meta.url);
const template = new URL("boards/_template/", packs);
const mcus = new Map<string, McuPack>(
  ["esp32s3", "stm32g474"].map((id) => [
    id,
    McuPackSchema.parse(JSON.parse(readFileSync(new URL(`mcus/${id}/mcu.json`, packs), "utf8"))),
  ]),
);
const baseBoard = JSON.parse(readFileSync(new URL("board.json", template), "utf8")) as Record<string, unknown>;
const basePins = readFileSync(new URL("pins.csv", template), "utf8");
const baseFiles = { "images/top.svg": { size: statSync(new URL("images/top.svg", template)).size } };

interface Case {
  name: string;
  board?: Record<string, unknown>;
  pins?: [string, string][];
  pinsCsv?: string;
  files?: Record<string, { size: number; width?: number; height?: number }>;
  expect: string[];
  level?: string;
}
const { cases } = JSON.parse(readFileSync(new URL("../fixtures/kit-cases.json", import.meta.url), "utf8")) as {
  cases: Case[];
};

function merge(base: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete out[k];
    else if (typeof v === "object" && !Array.isArray(v) && typeof out[k] === "object" && !Array.isArray(out[k]))
      out[k] = merge(out[k] as Record<string, unknown>, v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

function pinsOf(c: Case): string {
  if (c.pinsCsv !== undefined) return c.pinsCsv;
  let lines = basePins.split("\n");
  for (const [old, next] of c.pins ?? []) {
    const i = lines.findIndex((l) => l.startsWith(old));
    if (i < 0) throw new Error(`${c.name}: no line ${old}`);
    if (next === "") lines = lines.filter((_, j) => j !== i);
    else lines[i] = next + (lines[i] ?? "").slice(old.length);
  }
  return lines.join("\n");
}

describe("board kits", () => {
  it.each(cases)("$name", (c) => {
    const report = validateKit({
      board: merge(baseBoard, c.board ?? {}),
      pinsCsv: pinsOf(c),
      files: c.files ?? baseFiles,
      mcus,
      takenIds: new Set(["esp32-s3-devkitc1", "nucleo-g474re"]),
    });
    expect([...new Set(report.issues.map((i) => i.code))].sort()).toEqual([...c.expect].sort());
    if (c.level) expect(report.level).toBe(c.level);
    // Every problem says where it is: a step, and a CSV line for the pin list.
    for (const issue of report.issues) {
      if (issue.field === "position") expect(issue.line).toBeGreaterThan(1);
      // A problem on a line of pins.csv is shown at the Pins step.
      if (issue.line !== undefined) expect(issue.step).toBe("pins");
    }
  });

  it("turns the template into a board the gallery can draw", () => {
    const report = validateKit({ board: baseBoard, pinsCsv: basePins, files: baseFiles, mcus });
    const mcu = mcus.get("esp32s3");
    if (!report.kit || !report.level || !mcu) throw new Error("template invalid");
    const board = kitToBoard(report.kit, report.pins, mcu, report.level, (p) => `/api/boards/x/files/${p}`);
    expect(board.headers.map((h) => [h.id, h.side, h.pins.length])).toEqual([
      ["J1", "L", 10],
      ["J2", "R", 8],
    ]);
    expect(board.pinLabels.GPIO5).toBe("LED");
    expect(board.pinClasses.gnd).toEqual(["GND"]);
    expect(board.pinClasses.avoid).toContain("GPIO0");
    expect(board.model3d).toEqual({ procedural: "generic-board" });
    expect(board.image?.src).toBe("/api/boards/x/files/images/top.svg");
    expect(board.simulation.emulator?.engine).toBe("qemu-esp32s3");
  });
});

describe("a kit's light model (Etapa 20.7)", () => {
  it("becomes model3d.lite, a URL like the model's", () => {
    const board = { ...baseBoard, model: { file: "model.glb", license: "CC-BY-4.0", frame: "board", lite: "model-lite.glb" } };
    const files = { ...baseFiles, "model.glb": { size: 25000 }, "model-lite.glb": { size: 9000 } };
    const report = validateKit({ board, pinsCsv: basePins, files, mcus });
    const mcu = mcus.get("esp32s3");
    if (!report.kit || !report.level || !mcu) throw new Error(JSON.stringify(report.issues));
    const pack = kitToBoard(report.kit, report.pins, mcu, report.level, (p) => `/api/boards/x/files/${p}`);
    expect(pack.model3d).toEqual({ src: "/api/boards/x/files/model.glb", frame: "board", lite: "/api/boards/x/files/model-lite.glb" });
  });
});
