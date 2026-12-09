import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { collectBlocks } from "./handbook.ts";

// Etapa 16.4: the block library reaches the code reader without copying it.
describe("collectBlocks", () => {
  const envs = collectBlocks(resolve(process.cwd(), "../../packs/blocks"));
  const env = (id: string) => envs.find((e) => e.env === `BLK-${id}`);

  it("makes one environment per block, the example first", () => {
    expect(envs.length).toBeGreaterThanOrEqual(21);
    expect(env("bme688")?.files.map((f) => f.path)).toEqual([
      "BLK-bme688/example/main.c",
      "BLK-bme688/include/bme688.h",
      "BLK-bme688/bme688.c",
    ]);
    expect(env("bme688")?.about).toBe("BME688 environmental sensor");
  });

  it("puts a Python block's example at main.py, where the Pi starts", () => {
    expect(env("bme688-smbus")?.files.map((f) => f.path)).toEqual(["BLK-bme688-smbus/main.py", "BLK-bme688-smbus/bme688_smbus.py"]);
  });
});
