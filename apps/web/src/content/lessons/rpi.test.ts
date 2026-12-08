import { describe, expect, it } from "vitest";
import { BROWSER_LIMITS } from "@/domain/lesson";
import { rpiLessons } from "./rpi";

// Etapa 15.3: every Pi lab either runs in the browser (a pi-run preview) or says why it cannot.
describe("the Raspberry Pi labs", () => {
  it("run in the browser, or name what stops them", () => {
    for (const lab of rpiLessons) {
      if (lab.kind !== "lesson") continue;
      if (lab.hardware === "real") {
        expect(lab.browserLimit, lab.id).toBeDefined();
        expect(BROWSER_LIMITS, lab.id).toContain(lab.browserLimit);
        expect(lab.preview, lab.id).toBeUndefined();
      } else {
        expect(lab.preview?.widget, lab.id).toBe("pi-run");
      }
    }
  });

  it("RPI-24 and RPI-27 need the network, RPI-26 NumPy", () => {
    const limit = (id: string) => rpiLessons.find((l) => l.id === id && l.kind === "lesson");
    expect(limit("RPI-24")).toMatchObject({ browserLimit: "network" });
    expect(limit("RPI-26")).toMatchObject({ browserLimit: "numpy" });
    expect(limit("RPI-27")).toMatchObject({ browserLimit: "network" });
  });
});
