import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { I2cBus } from "../sensors/i2c.ts";
import { SimClock, timingContext } from "../sensors/timing.ts";
import { clarke, FOC_MOTOR, FocMotor, inverseClarke, inversePark, park } from "../systems/foc-motor.ts";
import { runWasm } from "./program.ts";

// Línea T, T2d.2: the real C of FOC-01 (packs/wasm-labs/foc), compiled to WebAssembly, on the model.

const bytes = readFileSync(new URL("../../fixtures/wasm/foc.wasm", import.meta.url));

async function run(limitMs: number, values: Record<string, number>) {
  const motor = new FocMotor();
  motor.input(values);
  let out = "";
  const bus = new I2cBus({ timing: timingContext({ mode: "ideal", clock: new SimClock() }) });
  const end = await runWasm(bytes, bus, { output: (t) => (out += t) }, { limitMs, suspend: false, motor });
  return { out, end, state: motor.poll()! };
}

describe("Clarke and Park", () => {
  it("with their inverses give back the input (1e-9)", () => {
    for (let i = 0; i < 1000; i++) {
      const a = Math.sin(i * 1.7) * 3;
      const b = Math.cos(i * 0.9) * 2;
      const theta = i * 0.37;
      const [alpha, beta] = clarke(a, b, -a - b);
      const [x, y] = inversePark(...park(alpha, beta, theta), theta);
      const back = inverseClarke(x, y);
      [a, b, -a - b].forEach((v, k) => expect(back[k]).toBeCloseTo(v, 9));
    }
  });
});

describe("FOC-01", { timeout: 60_000 }, () => {
  it("its own transforms close, it finds the sensor's offset, and it goes to 90° and stays", async () => {
    const { out, end, state } = await run(4000, { target: 90 });
    expect(end).toEqual({ kind: "time-limit" });
    expect(Number(/error (\S+)/.exec(out)?.[1])).toBeLessThan(1e-9);
    const offset = Number(/desfase (\S+)/.exec(out)?.[1]);
    expect(Math.abs(offset - FOC_MOTOR.sensorOffsetDeg)).toBeLessThan(5);
    expect(Math.abs((state["degrees"] as number) - 90)).toBeLessThan(0.5);
    expect(state).toMatchObject({ wasted: false, runaway: false });
  });
  it("30° of misalignment still works, 180° runs away", async () => {
    const some = await run(4000, { target: 90, error: 30 });
    expect(Math.abs((some.state["degrees"] as number) - 90)).toBeLessThan(1);
    const back = await run(4000, { target: 90, error: 180 });
    expect(back.state["runaway"]).toBe(true);
    expect(Math.sign(back.state["rpm"] as number)).toBe(-1);
  });
  it("without its motor, the program stops with a reason", async () => {
    const bus = new I2cBus({ timing: timingContext({ mode: "ideal", clock: new SimClock() }) });
    const end = await runWasm(bytes, bus, { output: () => {} }, { limitMs: 100, suspend: false });
    expect(end).toEqual({ kind: "trap", message: "this lab has no motor" });
  });
});
