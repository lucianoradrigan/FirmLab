import { describe, expect, it } from "vitest";
import { BOARDS, DEFAULT_BOARD_ID, defaultBoard, getBoard, loadBoards } from "./board-registry";
import { CHIPS, chipFor, loadChips } from "./chip-registry";

describe("board registry", () => {
  it("finds every pack under packs/boards and the default board", () => {
    expect([...BOARDS.keys()]).toContain(DEFAULT_BOARD_ID);
    expect(getBoard(DEFAULT_BOARD_ID)).toBe(defaultBoard);
    expect(getBoard("no-such-board")).toBeUndefined();
  });

  it("fails loudly, naming the file, on a broken pack or a folder that does not match the id", () => {
    const path = "../../../../packs/boards/x/board.json";
    expect(() => loadBoards({ [path]: { id: "x" } })).toThrow(/Invalid board pack .*boards\/x/);
    expect(() => loadBoards({ [path]: { ...defaultBoard } })).toThrow(/must match its folder/);
  });
});

describe("chip registry", () => {
  it("has the default board's microcontroller", () => {
    expect(CHIPS.has(defaultBoard.mcu)).toBe(true);
    expect(chipFor(defaultBoard.mcu).blocks.length).toBeGreaterThan(0);
    expect(() => chipFor("no-such-mcu")).toThrow(/packs\/mcus\/no-such-mcu/);
  });

  it("rejects chip content that does not match the schema", () => {
    expect(() => loadChips({ "../../../../packs/mcus/x/chip.json": { headline: [] } })).toThrow(
      /Invalid chip pack/,
    );
  });
});
