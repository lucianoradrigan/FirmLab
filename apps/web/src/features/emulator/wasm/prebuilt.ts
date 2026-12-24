import bme688 from "@firmlab/sim-core/wasm-drivers/bme688.wasm?url";
import bmi270 from "@firmlab/sim-core/wasm-drivers/bmi270.wasm?url";
import bmm350 from "@firmlab/sim-core/wasm-drivers/bmm350.wasm?url";
import firmlabI2c from "@firmlab/sim-core/wasm-drivers/firmlab-i2c.wasm?url";
import foc from "@firmlab/sim-core/wasm-drivers/foc.wasm?url";
import fxl6408 from "@firmlab/sim-core/wasm-drivers/fxl6408.wasm?url";
import type { WasmLab } from "@/domain/emulator/wasm-labs";

// Etapa 17.5: the reference drivers, compiled by `make wasm-drivers` (wasi-sdk 34.0) and shipped
// with the guide, so the SEN labs run without a runner (the Lite profile). sim-core's
// drivers.test.ts checks they match their sources.

export const PREBUILT_WASM: Readonly<Record<WasmLab["block"], string>> = {
  "firmlab-i2c": firmlabI2c,
  bme688,
  bmi270,
  bmm350,
  fxl6408,
  foc,
};
