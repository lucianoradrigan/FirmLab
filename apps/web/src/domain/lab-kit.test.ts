import { describe, expect, it } from "vitest";
import { evidenceLines, faulty, parseCsv, points } from "./lab-kit";

describe("a lab's kit", () => {
  it("reads its CSV: numbers, text and hexadecimal as it is", () => {
    const table = parseCsv("board,volts,id\n1,3.31,0x61\n2,,none\n");
    expect(table).toEqual({ head: ["board", "volts", "id"], rows: [[1, 3.31, "0x61"], [2, "", "none"]] });
    expect(points(table, "board", "volts")).toEqual([[1, 3.31]]);
  });

  it("puts the fault in one place only", () => {
    expect(faulty("a = 1; b = 2;", { find: "b = 2", change: "b = 3" })).toBe("a = 1; b = 3;");
    expect(() => faulty("x x", { find: "x", change: "y" })).toThrow();
    expect(() => faulty("x", { find: "z", change: "y" })).toThrow();
  });

  it("shows the notes in the reader's language and the monitor as it came out", () => {
    const text = "TS 750 mV | 25 C\n# la celda se enfría | the cell cools down\n";
    expect(evidenceLines(text, "en")).toEqual([{ note: false, text: "TS 750 mV | 25 C" }, { note: true, text: "the cell cools down" }]);
    expect(evidenceLines(text, "es")[1]?.text).toBe("la celda se enfría");
  });
});
