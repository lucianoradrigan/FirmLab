import { type BoardI2cInput, BME688_LOW, BMI270_AX, BMM350_MX, FXL6408_IN7 } from "./pins";

// Etapa 17.5: the ESP32 sensor labs that run in this browser as WebAssembly: the block's real
// driver and its example (the student's code), compiled with wasi-sdk, against sim-core's register
// models. The ESP32 is not emulated. Unchanged code runs the reference .wasm that ships with the
// guide (the Lite profile has no runner); edited code is compiled by the runner (apps/runner,
// family wasm-labs: the same lab ids and file names).

export interface WasmLab {
  /** The block (packs/blocks/<id>), its code bundled as BLK-<id>. */
  readonly block: "firmlab-i2c" | "bme688" | "bmi270" | "bmm350" | "fxl6408" | "foc";
  /** Línea T: an algorithm against a modelled plant, not a sensor driver: nothing for QEMU to run. */
  readonly algorithm?: true;
  /** The sliders (and sensor data sources) of the sensor board for this lab. */
  readonly sensors: readonly BoardI2cInput[];
}

export const WASM_LABS: Readonly<Record<string, WasmLab>> = {
  "SEN-01": { block: "firmlab-i2c", sensors: [] },
  "SEN-02": { block: "bme688", sensors: [BME688_LOW] },
  "SEN-03": { block: "bmi270", sensors: [BMI270_AX] },
  "SEN-04": { block: "bmm350", sensors: [BMM350_MX] },
  "SEN-05": { block: "fxl6408", sensors: [FXL6408_IN7] },
  // T2d.2: field-oriented control (packs/wasm-labs/foc) on sim-core's modelled motor.
  "FOC-01": { block: "foc", sensors: [], algorithm: true },
};

export const wasmLabOf = (lab: string): WasmLab | undefined => WASM_LABS[lab];

/** The bundled code environment of a lab's block (tools/firmware/handbook.ts). */
export const wasmEnvOf = (lab: WasmLab): string => (lab.block === "foc" ? "FOC-01" : `BLK-${lab.block}`);

/**
 * The student's files, by the names the runner takes: the example as main.c and the driver's
 * sources and headers. firmlab-i2c's own bus code is replaced in the browser (tools/wasm/compat):
 * only its example is the student's.
 */
export function wasmLabFiles(lab: WasmLab, bundled: readonly { readonly path: string; readonly role: string; readonly text: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of bundled) {
    if (f.role !== "lab") continue;
    const inner = f.path.split("/").slice(1).join("/");
    const name = inner.slice(inner.lastIndexOf("/") + 1);
    if (lab.algorithm) out[name] = f.text;
    else if (inner === "example/main.c") out["main.c"] = f.text;
    else if (lab.block !== "firmlab-i2c" && /\.(c|h)$/.test(name) && !inner.startsWith("example/")) out[name] = f.text;
  }
  // main.c first: it is what the student reads first.
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a === "main.c" ? -1 : b === "main.c" ? 1 : a.localeCompare(b))));
}
