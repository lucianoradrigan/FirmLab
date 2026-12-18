import { describe, expect, it } from "vitest";
import { catalog } from "@/platform/module-registry";
import type { ProjectState } from "../integration";
import { pinMapCode } from "../project-wiring";
import { linesUsing, pinWords } from "./code-lines";

const p: ProjectState = {
  boards: ["esp32-s3-devkitc1"],
  increments: [],
  links: [],
  parts: [
    { id: "p1", module: "bme688", board: "esp32-s3-devkitc1", pins: { SDA: "8", SCL: "9" } },
    { id: "p2", module: "led", board: "esp32-s3-devkitc1", pins: { ANODE: "4" } },
  ],
};

describe("the code lines that use a pin (Etapa 26.4)", () => {
  it("finds a part's constants in the pin map and in the program, never a bare number", () => {
    const words = pinWords(p, catalog, "esp32-s3-devkitc1", new Set(), "p1");
    expect(words).toContain("BME688_SDA");
    expect(words).toContain("BME688_ADDR");
    expect(words).not.toContain("8");
    const program = "#include <Wire.h>\nvoid setup() {\n  Wire.begin(BME688_SDA, BME688_SCL);\n  delay(8);\n  pinMode(LED_ANODE, OUTPUT);\n}\n";
    const found = linesUsing({ map: pinMapCode(p, "esp32-s3-devkitc1", catalog), program }, words);
    expect(found.filter((l) => l.file === "program").map((l) => l.line)).toEqual([3]);
    expect(found.some((l) => l.file === "map" && l.text.includes("BME688_SDA"))).toBe(true);
  });
  it("finds a net's lines by its pins: the LED's pin is not the I²C's", () => {
    const words = pinWords(p, catalog, "esp32-s3-devkitc1", new Set(["4"]));
    expect(words).toEqual(["GPIO4", "LED_ANODE"]);
  });
});
