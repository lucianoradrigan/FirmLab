import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import { GUIDED } from "./guided";
import { OBJECT_LESSONS } from "./lessons/objects";
import { alarmNotice, beamLux, OBJECT_LABS, radarCm, radarPoint } from "./object-labs";

// Etapa 23.6: the project labs' data: parts that exist, on Uno pins, and steps a student can pass.

describe("the project labs OBJ-01…06", () => {
  it("wire parts of the catalogue, each pin once", () => {
    expect(Object.keys(OBJECT_LABS)).toEqual(["OBJ-01", "OBJ-02", "OBJ-03", "OBJ-04", "OBJ-05", "OBJ-06"]);
    for (const [id, lab] of Object.entries(OBJECT_LABS)) {
      const pins = lab.parts.flatMap((p) => Object.values(p.pins));
      expect(new Set(pins).size, id).toBe(pins.length);
      for (const p of lab.parts) expect(catalog.module(p.module), `${id} ${p.module}`).toBeDefined();
    }
  });

  it("are guided lessons of the Arduino track with the parts preview and automatic checks", () => {
    for (const lesson of OBJECT_LESSONS) {
      if (lesson.kind !== "lesson") continue;
      expect(lesson.preview?.widget, lesson.id).toBe("uno-parts");
      const steps = GUIDED[lesson.id] ?? [];
      expect(steps.length, lesson.id).toBeGreaterThanOrEqual(4);
      expect(steps.filter((s) => s.check.kind === "serial").length, lesson.id).toBeGreaterThanOrEqual(2);
      // «Why it works» on every step, and links to the theory or to the parts' pages.
      expect(steps.every((s) => s.why.length > 20), lesson.id).toBe(true);
      expect(steps.filter((s) => s.link).length, lesson.id).toBeGreaterThanOrEqual(3);
      for (const s of steps) if (s.check.kind === "serial") expect(() => new RegExp(s.check.kind === "serial" ? s.check.pattern : "")).not.toThrow();
    }
  });

  it("reads the radar and the alarm from the monitor, and lights the follower by angle", () => {
    expect(radarPoint("radar: 50 35\r")).toEqual({ angle: 50, cm: 35 });
    expect(radarPoint("distancia: 50 cm")).toBeNull();
    expect(alarmNotice('aviso: firmlab/alarma {"puerta":"abierta","n":1}')).toEqual({ topic: "firmlab/alarma", message: '{"puerta":"abierta","n":1}' });
    expect(radarCm(50, 40)).toBe(40);
    expect(radarCm(90, 40)).toBe(150);
    expect(beamLux(120, 120)).toBe(500);
    expect(beamLux(100, 120)).toBeGreaterThan(beamLux(140, 160) - 1);
    expect(beamLux(0, 120)).toBe(10);
  });
});
