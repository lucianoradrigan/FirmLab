import { existsSync } from "node:fs";
import { resolve } from "node:path";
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

  it("RPI-24 and RPI-27 need the network; RPI-26 runs with NumPy (Etapa 18.7)", () => {
    const limit = (id: string) => rpiLessons.find((l) => l.id === id && l.kind === "lesson");
    expect(limit("RPI-24")).toMatchObject({ browserLimit: "network" });
    expect(limit("RPI-26")).toMatchObject({ preview: { widget: "pi-run" } });
    expect(limit("RPI-26")).not.toHaveProperty("browserLimit");
    expect(limit("RPI-27")).toMatchObject({ browserLimit: "network" });
  });

  // Etapa 16.4: the preview runs the lesson's `code` environment: a handbook folder or a block.
  it("each browser lab names code that exists, with a main.py to start", () => {
    const repo = resolve(process.cwd(), "../..");
    const handbook = resolve(repo, "packs/courses/firmware-v9/source/lab_projects/09_expanded");
    for (const lab of rpiLessons) {
      if (lab.kind !== "lesson" || lab.preview?.widget !== "pi-run") continue;
      const env = lab.code ?? lab.id;
      const main = env.startsWith("BLK-")
        ? resolve(repo, "packs/blocks", env.slice(4), "example/main.py")
        : resolve(handbook, env, "main.py");
      expect(existsSync(main), `${lab.id} → ${main}`).toBe(true);
    }
  });
});
