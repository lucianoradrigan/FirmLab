import { describe, expect, it } from "vitest";
import type { Board } from "@/domain/board";
import { modelOf } from "@/features/home/board3d/models";
import { BOARDS, getBoard } from "@/platform/board-registry";
import { chipFor } from "@/platform/chip-registry";
import { descentKey, descentSource } from "./descent-source";

// Etapa 15.1: every board's descent starts from its own model and aims at its own chip.
const EXPECTED = {
  "esp32-s3-devkitc1": { kind: "module", part: "module", model: "board.model" },
  "arduino-uno-r3": { kind: "package", part: "atmega328p", model: "board.modelFile" },
  "nucleo-g474re": { kind: "package", part: "mcu", model: "board.modelNucleo" },
  "raspberry-pi-5": { kind: "package", part: "bcm2712", model: "board.modelFile" },
  "raspberry-pi-zero-2w": { kind: "package", part: "rp3a0", model: "board.modelFile" },
} as const;

const boardOf = (id: string): Board => {
  const board = getBoard(id);
  if (!board) throw new Error(`no board ${id}`);
  return board;
};

describe("each board's descent (Etapa 15.1)", () => {
  for (const [id, want] of Object.entries(EXPECTED)) {
    it(`${id}: its own model and its chip's anchor`, () => {
      const board = boardOf(id);
      const source = descentSource(board, chipFor(board.mcu).about);
      expect(source?.kind).toBe(want.kind);
      expect(source?.part).toBe(want.part);
      expect(modelOf(board).label).toBe(want.model);
      const anchor = board.parts.find((p) => p.id === want.part)?.anchor;
      expect(anchor, `${id} needs an anchor for ${want.part}`).toBeDefined();
      expect(source?.anchor).toEqual(anchor?.map((mm) => mm / 10));
    });
  }

  it("never lends the DevKitC's module dive to another board with an ESP32-S3", () => {
    const devkit = boardOf("esp32-s3-devkitc1");
    const other: Board = { ...devkit, id: "my-s3", model3d: { procedural: "generic-board" } };
    const about = chipFor("esp32s3").about;
    expect(descentSource(other, about)?.kind).not.toBe("module");
  });

  it("keys a scene by board, model and chip, so switching builds a new one", () => {
    const keys = [...BOARDS.values()].map((b) => descentKey(b, b.mcu));
    expect(new Set(keys).size).toBe(keys.length);
  });
});
