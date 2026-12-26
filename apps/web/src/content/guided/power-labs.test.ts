import { describe, expect, it } from "vitest";
import { GUIDED } from "./index";
import RUNS from "./recordings/power.json";

// Línea P, P6: what the 14 Arduino programs really printed in QEMU next to their plant (tools/lab-kits/record.py), with
// a mark `<<<x>>>` where something was sent or moved. A step that asks to change the program has its own run, «LAB:step».
const text = (key: string) => (RUNS as Record<string, string>)[key] ?? "";
const labs = Object.keys(RUNS).filter((key) => !key.includes(":"));

describe("the module and power labs, step by step", () => {
  it("are the fourteen, each with a run", () => expect(labs).toHaveLength(14));

  it.each(labs)("%s: every step the monitor ticks is ticked by the real program", (id) => {
    const steps = GUIDED[id] ?? [];
    expect(steps.length).toBeGreaterThanOrEqual(3);
    for (const step of steps) if (step.check.kind === "serial") expect(new RegExp(step.check.pattern).test(text(`${id}:${step.id}`) || text(id)), step.id).toBe(true);
  });

  it("starting the lab does not tick the steps that ask for something to be done", () => {
    const start = (id: string) => text(id).split("<<<")[0] ?? "";
    const early = (id: string) => (GUIDED[id] ?? []).flatMap((s) => (s.check.kind === "serial" && new RegExp(s.check.pattern).test(start(id)) ? [s.id] : []));
    expect(early("MOD-02")).toEqual([]);
    expect(early("POT-01")).not.toContain("fix");
    expect(early("POT-03")).not.toContain("cold");
    expect(early("POT-08")).toEqual(["on"]);
    expect(early("POT-10")).toEqual(["whole"]);
  });
});
