import { describe, expect, it } from "vitest";
import templateBoard from "../../../../packs/boards/_template/board.json";
import templatePins from "../../../../packs/boards/_template/pins.csv?raw";
import { toBoard } from "./user-boards";

describe("boards added through the API", () => {
  const stored = { id: "example-sensor-node", board: templateBoard, pinsCsv: templatePins, files: ["images/top.svg"], level: "emulated" as const };

  it("become the same Board the packs give", () => {
    const board = toBoard(stored);
    expect(board?.id).toBe("example-sensor-node");
    expect(board?.tracks).toEqual([]);
    expect(board?.image?.src).toMatch(/\/boards\/example-sensor-node\/files\/images\/top\.svg$/);
  });

  it("are left out when their kit no longer reads or names an unknown MCU", () => {
    expect(toBoard({ ...stored, board: { ...templateBoard, mcu: "z80" } })).toBeNull();
    expect(toBoard({ ...stored, pinsCsv: "nothing" })).toBeNull();
    expect(toBoard({ ...stored, level: null })).toBeNull();
  });
});
