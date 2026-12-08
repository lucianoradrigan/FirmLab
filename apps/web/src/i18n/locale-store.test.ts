import { describe, expect, it } from "vitest";
import { choiceOf } from "./locale-store";
import { REMOVED_LOCALES } from "./locales";

describe("the stored language choice (Etapa 14.5)", () => {
  it("keeps English, Spanish and auto", () => {
    expect(choiceOf("en")).toBe("en");
    expect(choiceOf("es")).toBe("es");
    expect(choiceOf("auto")).toBe("auto");
  });

  it("brings a reader who had picked a removed language back in English, without an error", () => {
    for (const removed of REMOVED_LOCALES) expect(choiceOf(removed)).toBe("en");
  });

  it("treats anything else unknown as the default (auto in tests)", () => {
    expect(choiceOf("klingon")).toBe("auto");
    expect(choiceOf(null)).toBe("auto");
  });
});
