import { describe, expect, it } from "vitest";
import { canGoNext, checkPasses, type GuidedStep, guidedSteps, hintsShown, isFullyGuided, resumeAt } from "./guided";

const step: GuidedStep = {
  id: "s1",
  goal: "Blink",
  do: "Run it",
  expect: "LED on",
  check: { kind: "serial", pattern: "LED (on|off)" },
  hints: ["one", "two", "three"],
  why: "because",
};

describe("guided steps", () => {
  it("uses the lesson's own steps, or turns its plain steps into manual ones without inventing text", () => {
    expect(guidedSteps({ id: "UNO-01", guided: [step], steps: ["a"] })).toEqual([step]);
    const adapted = guidedSteps({ id: "X-1", steps: ["Wire it", "Run it"] });
    expect(adapted.map((s) => [s.id, s.do, s.goal, s.check.kind, s.hints.length])).toEqual([
      ["X-1-1", "Wire it", "", "manual", 0],
      ["X-1-2", "Run it", "", "manual", 0],
    ]);
    expect(isFullyGuided({ guided: [step] })).toBe(true);
    expect(isFullyGuided({})).toBe(false);
  });

  it("passes a serial check when the monitor matches, and never a manual one by itself", () => {
    expect(checkPasses(step.check, { serial: "boot\nLED on\n" })).toBe(true);
    expect(checkPasses(step.check, { serial: "boot\n" })).toBe(false);
    expect(checkPasses({ kind: "serial", pattern: "(" }, { serial: "(" })).toBe(false);
    // Etapa 18.6: a step about waiting passes only with the real sensor times.
    const wait = { kind: "serial", pattern: "T=2\\d", timing: "real" } as const;
    expect(checkPasses(wait, { serial: "T=22", timing: "real" })).toBe(true);
    expect(checkPasses(wait, { serial: "T=22", timing: "ideal" })).toBe(false);
    expect(checkPasses(wait, { serial: "T=22" })).toBe(false);
    expect(checkPasses({ kind: "manual" }, { serial: "anything" })).toBe(false);
  });

  it("opens Next on a passed check or a tick, resumes at the first open step and gives hints one by one", () => {
    expect(canGoNext(false, false)).toBe(false);
    expect(canGoNext(true, false)).toBe(true);
    expect(canGoNext(false, true)).toBe(true);
    expect(resumeAt(3, (i) => i < 1)).toBe(1);
    expect(resumeAt(3, () => true)).toBe(2);
    expect(resumeAt(0, () => false)).toBe(0);
    expect(hintsShown(step, 0)).toEqual([]);
    expect(hintsShown(step, 2)).toEqual(["one", "two"]);
    expect(hintsShown(step, 9)).toEqual(["one", "two", "three"]);
  });
});
