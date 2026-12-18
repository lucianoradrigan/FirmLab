import { describe, expect, it } from "vitest";
import { starterKeys } from "./starters";

describe("starterKeys", () => {
  it("fits the screen", () => {
    expect(starterKeys("/lessons/ST-26/code")).toContain("labStuck");
    expect(starterKeys("/pcb/check")).toContain("pcbDrc");
    expect(starterKeys("/boards/nucleo-g474re")).toContain("boardPins");
    expect(starterKeys("/")).toHaveLength(4);
  });

  it("always offers questions from elsewhere in the course, whatever the screen", () => {
    const crossCourse = ["pcbStackup", "rpiGpio", "stm32Pwm", "canBus"];
    for (const path of ["/", "/lessons", "/lessons/ESP-21", "/pcb", "/theory/pcb-v12/x", "/boards/esp32-s3-devkitc1"]) {
      const keys = starterKeys(path);
      expect(keys.filter((k) => crossCourse.includes(k)).length).toBeGreaterThanOrEqual(2);
      expect(new Set(keys).size).toBe(keys.length);
    }
    // On the PCB screens, a firmware question; on a lab, a PCB one.
    expect(starterKeys("/pcb")).toContain("stm32Pwm");
    expect(starterKeys("/lessons/ESP-21")).toContain("pcbStackup");
  });
});

describe("Colegio's starters (Etapa 24.5)", () => {
  it("are about its projects, wherever the student is", () => {
    expect(starterKeys("/colegio/proyectos/COL-01", "colegio")).toEqual(["colStuck", "colResistor", "colMap", "colSonar"]);
    expect(starterKeys("/settings", "colegio")).toEqual(starterKeys("/colegio", "colegio"));
    expect(starterKeys("/lessons/02")).not.toContain("colStuck");
  });
});
