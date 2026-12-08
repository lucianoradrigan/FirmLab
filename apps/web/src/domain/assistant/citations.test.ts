import { describe, expect, it } from "vitest";
import { citedNumbers, segmentAnswer, shortTitle } from "./citations";

describe("segmentAnswer", () => {
  it("turns [n] and [n, m] into citations", () => {
    expect(segmentAnswer("Usa un buffer [2]. La ISR solo guarda [1, 2].", 6)).toEqual([
      { kind: "text", text: "Usa un buffer " },
      { kind: "cite", n: 2 },
      { kind: "text", text: ". La ISR solo guarda " },
      { kind: "cite", n: 1 },
      { kind: "cite", n: 2 },
      { kind: "text", text: "." },
    ]);
  });

  it("leaves numbers outside the sources, and array indexing, as text", () => {
    expect(segmentAnswer("buf[7] = x [9]", 6)).toEqual([{ kind: "text", text: "buf[7] = x [9]" }]);
  });

  it("lists cited numbers once, in order", () => {
    expect(citedNumbers("a [3] b [1][3] c [8]", 6)).toEqual([3, 1]);
  });
});

describe("shortTitle", () => {
  it("drops the book from a breadcrumb", () => {
    expect(shortTitle("Firmware Handbook › 80 ST-26 › 80.4 Code walkthrough")).toBe("80 ST-26 › 80.4 Code walkthrough");
    expect(shortTitle("esp-labs › 02-led")).toBe("esp-labs › 02-led");
  });
});
