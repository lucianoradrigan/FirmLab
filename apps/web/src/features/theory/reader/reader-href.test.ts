import { describe, expect, it } from "vitest";
import { readerHref, viewOf } from "./reader-href";

describe("reader routes", () => {
  it("builds the reader's links", () => {
    expect(readerHref("pcb-v12", "step-1-create-the-project", "book")).toBe("/theory/pcb-v12/step-1-create-the-project?view=book");
    expect(readerHref("firmware-v9", null, "web")).toBe("/theory/firmware-v9?view=web");
    expect(readerHref("firmware-v9", "u", "web", "eq-4")).toBe("/theory/firmware-v9/u?view=web&at=eq-4");
  });
  it("opens Book view unless the link points into the text or there is no PDF", () => {
    expect(viewOf(null, null, true)).toBe("book");
    expect(viewOf(null, "fig-3", true)).toBe("web");
    expect(viewOf("book", null, false)).toBe("web");
    expect(viewOf("web", null, true)).toBe("web");
  });
});
