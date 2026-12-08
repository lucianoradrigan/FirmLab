// Etapa 2 (PLAN.md): los datos de la placa y del chip pasan de TypeScript a packs JSON
// (packs/boards, packs/mcus) sin cambio visible. Estos snapshots se generaron con el código
// ANTERIOR a la extracción (commit 2937da7) y no se regeneran: cualquier diferencia de datos o de
// reglas falla aquí. El test se adaptó a la API nueva; la forma de su salida es la misma.
import { describe, expect, it } from "vitest";
import { chipFor } from "@/content/chip";

const CHIP = chipFor("esp32s3");
import { bleLessons } from "@/content/lessons/ble";
import { displayLessons } from "@/content/lessons/display";
import { introLessons } from "@/content/lessons/intro";
import { rfidLessons } from "@/content/lessons/rfid";
import { soundLessons } from "@/content/lessons/sound";
import { wifiLessons } from "@/content/lessons/wifi";
import { boardHeader, classifyPin, pinLabel } from "@/domain/board";
import { boardParts, partLessons } from "@/features/home/board3d/parts";
import chipBaseline from "./__parity__/chip.json";
import { defaultBoard as board } from "./board-registry";

const LESSONS = [
  ...introLessons,
  ...displayLessons,
  ...wifiLessons,
  ...rfidLessons,
  ...bleLessons,
  ...soundLessons,
];

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const HEADER = { L: boardHeader(board, "L"), R: boardHeader(board, "R") };

describe("board pack parity (ESP32-S3 DevKitC-1)", () => {
  it("keeps the header, pin classes and labels", async () => {
    const pins = [...new Set([...HEADER.L, ...HEADER.R])];
    const classes = Object.fromEntries(pins.map((p) => [p, [classifyPin(board, p), pinLabel(board, p)]]));
    await expect(json({ header: HEADER, classes })).toMatchFileSnapshot("./__parity__/board.json");
  });

  it("keeps the board parts and the lessons that use each one", async () => {
    const parts = boardParts(board).map((p) => ({
      id: p.id,
      part: p.part,
      side: p.side,
      lessons: partLessons(p, LESSONS).map((l) => l.id),
    }));
    await expect(json(parts)).toMatchFileSnapshot("./__parity__/parts.json");
  });

  // zod returns an object's keys in schema order, so the chip is compared by value (key order is
  // not data) against the same baseline file, which is never rewritten.
  // `about` (Etapa 13.9) is new: the baseline predates it and keeps everything else.
  it("keeps the chip content", () => {
    const { about: _about, ...content } = CHIP;
    expect(JSON.parse(json(content))).toEqual(chipBaseline);
  });
});
