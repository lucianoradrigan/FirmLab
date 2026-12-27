import { describe, expect, it } from "vitest";
import { type Mark, numberSides } from "./mark-numbers";

const side = (...marks: (Mark | null)[]) => numberSides(marks, 1.5, "wide");

describe("the numbers of a picture's marks", () => {
  it("go beside the mark, on the side where there is room", () => {
    expect(side([0.4, 0.4, 0.2, 0.1])).toEqual(["start"]);
    expect(side([0, 0.4, 0.2, 0.1])).toEqual(["end"]);
    expect(side([0, 0.4, 1, 0.1])).toEqual(["above"]);
  });

  it("do not cover a neighbour: two tabs side by side, two rows together", () => {
    expect(side([0.01, 0.1, 0.2, 0.1], [0.22, 0.1, 0.2, 0.1])).toEqual(["above", "end"]);
    expect(side([0, 0.3, 1, 0.05], [0, 0.36, 1, 0.05])).toEqual(["above", "below"]);
  });

  it("skips a mark that is outside the phone's crop", () => {
    expect(side(null, [0.4, 0.4, 0.2, 0.1])).toEqual([null, "start"]);
  });
});
