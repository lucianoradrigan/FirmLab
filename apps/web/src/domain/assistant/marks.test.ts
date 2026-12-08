import { describe, expect, it } from "vitest";
import { inlineMarks } from "./marks";

describe("inlineMarks", () => {
  it("finds bold and code", () => {
    expect(inlineMarks("Usa **LEDC** con `ledcWrite()`.")).toEqual([
      { kind: "plain", text: "Usa " },
      { kind: "strong", text: "LEDC" },
      { kind: "plain", text: " con " },
      { kind: "code", text: "ledcWrite()" },
      { kind: "plain", text: "." },
    ]);
  });

  it("leaves an unclosed mark as text", () => {
    expect(inlineMarks("a ** b")).toEqual([{ kind: "plain", text: "a ** b" }]);
  });
});
