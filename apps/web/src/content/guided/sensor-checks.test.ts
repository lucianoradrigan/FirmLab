// @vitest-environment node
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { i2cModel, I2cBus, setI2cValues, SimClock, timingContext, type TimingMode } from "@firmlab/sim-core/sensors";
import { runWasm, WASM_SENSOR_BOARD } from "@firmlab/sim-core/wasm";
import { describe, expect, it } from "vitest";
import { checkPasses, type GuidedStep } from "@/domain/guided";
import { WASM_LABS } from "@/domain/emulator/wasm-labs";
import { GUIDED } from "./index";

// Etapa 17.5: the SEN labs' automatic checks, against the console of the real drivers run as
// WebAssembly (the reference .wasm the guide ships), with the sliders' starting values; and a
// driver with a wrong register, which must not pass.

const fixtures = join(dirname(createRequire(import.meta.url).resolve("@firmlab/sim-core/wasm-drivers/manifest.json")));

async function console_(file: string, mode: TimingMode = "ideal"): Promise<string> {
  const bus = new I2cBus({ timing: timingContext({ mode, clock: new SimClock() }) });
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
  it.each(Object.entries(WASM_LABS).filter(([, w]) => !w.algorithm))("%s: the reference driver passes its step", async (lab, wasm) => {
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

// Etapa 18.6: each SEN lab's step about waiting checks the run with the real sensor times: the
// reference driver passes; the same output in ideal mode does not count; a driver without its
// waits does not pass.
describe("the SEN labs' steps about waiting (Etapa 18.6)", () => {
  const timedStep = (lab: string): GuidedStep => {
    const step = (GUIDED[lab] ?? []).find((s) => s.check.kind === "serial" && s.check.timing === "real");
    if (!step) throw new Error(`${lab} has no step about waiting`);
    return step;
  };

  it.each(Object.entries(WASM_LABS).filter(([, w]) => !w.algorithm))("%s: the reference driver passes it in real times, not in ideal", async (lab, wasm) => {
    const step = timedStep(lab);
    const serial = await console_(wasm.block, "real");
    expect(checkPasses(step.check, { serial, timing: "real" }), serial).toBe(true);
    expect(checkPasses(step.check, { serial, timing: "ideal" })).toBe(false);
  });

  it("the drivers without their waits fail SEN-02's and SEN-03's steps in real times", async () => {
    for (const [lab, file] of [["SEN-02", "bme688-no-wait"], ["SEN-03", "bmi270-no-wait"]] as const) {
      const serial = await console_(file, "real");
      expect(checkPasses(timedStep(lab).check, { serial, timing: "real" }), `${lab}: ${serial}`).toBe(false);
    }
  });
});
