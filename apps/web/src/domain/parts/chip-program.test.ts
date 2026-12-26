import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { chipFile, readChip } from "@firmlab/sim-core/parts";
import { describe, expect, it } from "vitest";
import { CHIP_BOARDS, CHIP_EXAMPLE, type ChipBoard, chipProgram } from "./chip-program";

// The example's program is compiled and run for real: the Uno's in own-chip.test.ts (sim-core), the
// ESP32-S3's in QEMU (apps/runner/tests). Both read these files, that must be what the page writes.
const DIR = resolve(import.meta.dirname, "../../../../../packs/firmware/tools/own-chip");
const FOLDER: Readonly<Record<ChipBoard, string>> = { "arduino-uno-r3": "arduino-avr", "esp32-s3-devkitc1": "esp32-arduino" };

describe("the program of a chip of one's own", () => {
  it("starts from a good table, in both languages", () => {
    for (const lang of ["es", "en"] as const) expect(readChip(chipFile(CHIP_EXAMPLE[lang]))).toEqual({ ok: true, table: CHIP_EXAMPLE[lang] });
  });
  it("is the one that is compiled and run (UPDATE_CHIP=1 writes it)", () => {
    const boards = Object.keys(CHIP_BOARDS) as ChipBoard[];
    if (process.env["UPDATE_CHIP"]) for (const board of boards) writeFileSync(resolve(DIR, FOLDER[board], "main.cpp"), chipProgram(CHIP_EXAMPLE.es, board));
    for (const board of boards) expect(chipProgram(CHIP_EXAMPLE.es, board), board).toBe(readFileSync(resolve(DIR, FOLDER[board], "main.cpp"), "utf8"));
  });
  it("reads each register in its own way", () => {
    const text = chipProgram({ ...CHIP_EXAMPLE.es, registers: [{ address: "0x1", name: "A", signed: true }, { address: "0x2", name: "B", bytes: 2, order: "lsb", input: "level", lsb: 0.5, offset: -40 }], inputs: [] }, "arduino-uno-r3");
    expect(text).toContain("Serial.println((int8_t)raw);");
    expect(text).toContain("readChip(REG_B, 2, LSB_FIRST, raw)");
    expect(text).toContain("Serial.println(raw * 0.5 - 40.0, 1);");
    expect(text).not.toContain("if (!writeChip(");
  });
});
