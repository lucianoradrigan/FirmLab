// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { i2cModel, I2cBus, setI2cValues } from "@firmlab/sim-core/sensors";
import { runWasm, WASM_SENSOR_BOARD } from "@firmlab/sim-core/wasm";
import { describe, expect, it } from "vitest";
import { checkPasses, type GuidedStep } from "@/domain/guided";
import { WASM_LABS } from "@/domain/emulator/wasm-labs";
import { GUIDED } from "./index";

// Etapa 17.5: the SEN labs' automatic checks, against the console of the real drivers run as
// WebAssembly (the reference .wasm the guide ships), with the sliders' starting values; and a
// driver with a wrong register, which must not pass.

const fixtures = join(dirname(createRequire(import.meta.url).resolve("@firmlab/sim-core/wasm-drivers/manifest.json")));

async function console_(file: string): Promise<string> {
  const bus = new I2cBus();
  for (const s of WASM_SENSOR_BOARD) {
    const device = i2cModel(s.model, s.address);
    if (!device) throw new Error(s.model);
    for (const lab of Object.values(WASM_LABS))
      for (const slider of lab.sensors)
        if (slider.address === s.address) setI2cValues(device, { [slider.value]: slider.initial });
    bus.attach(device);
  }
  let out = "";
  await runWasm(readFileSync(join(fixtures, `${file}.wasm`)), bus, { output: (t) => (out += t) }, { limitMs: 3000, suspend: false });
  return out;
}

const autoStep = (lab: string): GuidedStep => {
  const step = (GUIDED[lab] ?? []).find((s) => s.check.kind === "serial");
  if (!step) throw new Error(`${lab} has no automatic step`);
  return step;
};

describe("the ESP32 sensor labs' automatic checks (Etapa 17.5)", () => {
  it.each(Object.entries(WASM_LABS))("%s: the reference driver passes its step", async (lab, wasm) => {
    const step = autoStep(lab);
    const serial = await console_(wasm.block);
    expect(checkPasses(step.check, { serial }), serial).toBe(true);
  });

  it("a BME688 driver that reads its calibration one register off fails SEN-02's check", async () => {
    const serial = await console_("bme688-wrong-register");
    expect(serial).toMatch(/^T=/m);
    expect(checkPasses(autoStep("SEN-02").check, { serial })).toBe(false);
  });
});
