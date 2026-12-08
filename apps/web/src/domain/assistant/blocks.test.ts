import { describe, expect, it } from "vitest";
import { languageOf, splitAnswer } from "./blocks";

describe("splitAnswer", () => {
  it("keeps prose without a block as one part", () => {
    expect(splitAnswer("A pull-up keeps the line high [1].")).toEqual([{ kind: "prose", text: "A pull-up keeps the line high [1]." }]);
  });

  it("takes out one fenced example with its language", () => {
    const parts = splitAnswer("Read it in one transaction [1].\n\n```c\nuint8_t v;\nread(&v);\n```\n\nAdapt it [2].");
    expect(parts).toEqual([
      { kind: "prose", text: "Read it in one transaction [1]." },
      { kind: "code", language: "cpp", code: "uint8_t v;\nread(&v);", closed: true },
      { kind: "prose", text: "Adapt it [2]." },
    ]);
  });

  it("shows a block that is still streaming", () => {
    expect(splitAnswer("Idea:\n```python\nprint(1)").at(-1)).toEqual({ kind: "code", language: "python", code: "print(1)", closed: false });
  });

  it("knows the usual language tags", () => {
    expect(languageOf("C++")).toBe("cpp");
    expect(languageOf("bash")).toBe("shell");
    expect(languageOf("")).toBe("text");
  });
});
