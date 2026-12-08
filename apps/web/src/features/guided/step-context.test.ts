import { describe, expect, it } from "vitest";
import type { GuidedStep } from "@/domain/guided";
import { describeStep } from "./step-context";

describe("the guided step as the tutor reads it", () => {
  it("is plain text with where the student is, the goal, the action and the check", () => {
    const step: GuidedStep = {
      id: "run",
      goal: "See it <b>run</b>.",
      do: "Build and run <code>UNO-01</code>.",
      expect: "<code>LED on</code>",
      check: { kind: "serial", pattern: "LED on" },
      hints: ["secret hint"],
      why: "because",
    };
    const text = describeStep("UNO-01", step, 1, 4, false);
    expect(text).toBe(
      "UNO-01, step 2 of 4.\nGoal: See it run.\nDo: Build and run UNO-01.\nExpected: LED on\nChecked automatically from the serial monitor.",
    );
    expect(text).not.toContain("secret hint");
  });
});
