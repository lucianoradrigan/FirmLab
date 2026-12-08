import { describe, expect, it } from "vitest";
import { unitAtPage } from "./book-files";

describe("unitAtPage", () => {
  it("is the last unit that starts on or before the page", () => {
    const order = ["a", "b", "c", "d"];
    const pages = { a: [1, null], b: [4, 700], c: [4, 300], d: [9, null] } as const;
    expect(unitAtPage(order, pages, 1)).toBe("a");
    expect(unitAtPage(order, pages, 5)).toBe("c");
    expect(unitAtPage(order, pages, 200)).toBe("d");
    expect(unitAtPage(order, {}, 3)).toBeNull();
  });
});
