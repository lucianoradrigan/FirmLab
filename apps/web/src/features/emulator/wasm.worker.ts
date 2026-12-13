// The ESP32 sensor labs as WebAssembly (Etapa 17.5) in their own thread: packages/sim-core/src/wasm
// serves the emulator protocol on this worker's messages.
import { serveWasm } from "@firmlab/sim-core/wasm";

serveWasm(self);
