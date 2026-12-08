import { describe, expect, it } from "vitest";
import { describeBuild, describeCheck, lessonOfRoute, serialTail } from "./screen";

describe("screen context", () => {
  it("keeps the last serial lines", () => {
    expect(serialTail(["a", "b", "c"], 2)).toBe("b\nc");
  });

  it("describes a failed build, errors first", () => {
    const text = describeBuild(
      [
        { file: "main.c", line: 3, severity: "warning", message: "unused" },
        { file: "main.c", line: 9, severity: "error", message: "expected ';'" },
      ],
      "",
    );
    expect(text).toBe("main.c:9: error: expected ';'\nmain.c:3: warning: unused");
    expect(describeBuild([], "x\nlinker failed")).toBe("x\nlinker failed");
  });

  it("describes a KiCad check", () => {
    const text = describeCheck(
      "node",
      { ran: false },
      { ran: true, errors: 1, warnings: 0, violations: [{ severity: "error", type: "clearance", description: "Clearance 0.1 mm" }] },
    );
    expect(text).toBe("Project node\nERC: not run\nDRC: 1 errors, 0 warnings\n- error clearance: Clearance 0.1 mm");
  });

  it("finds the lesson in a route", () => {
    expect(lessonOfRoute("/lessons/ST-26/code")).toBe("ST-26");
    expect(lessonOfRoute("/theory/x")).toBe("");
  });
});
