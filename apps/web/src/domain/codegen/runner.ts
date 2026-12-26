import type { ModulePack } from "@firmlab/pack-schema/module";
import type { ProjectState } from "../integration";
import type { GeneratedBoard } from "./types";

// Etapa 20.4: a generated project, as the runner's POST /api/build takes it (lab "PROYECTO"): flat
// source names, the Uno sketch as main.cpp and the NUCLEO's files beside project.c. The ESP-IDF
// projects build with idf.py (tools/codegen/build-examples.sh); the Pi's program needs no build.

export const PROJECT_LAB = "PROYECTO";
/** Línea T, T2.7: the ESP32-S3 boards whose Arduino-ESP32 project builds and runs in QEMU. */
export const ESP32_RUNS: ReadonlySet<string> = new Set(["esp32-s3-devkitc1", "esp32-s3-wroom-1", "im-v2"]);
const SOURCE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}\.(?:c|cpp|h|hpp)$/;

export function runnerFiles(gen: GeneratedBoard): Record<string, string> | null {
  if (gen.family !== "arduino" && gen.family !== "stm32-hal") return null;
  // Etapa 22, Línea T (T2.7): the runner builds generated sketches for the Uno and the ESP32-S3;
  // STM32duino projects build with their platformio.ini (tools/codegen/build-examples.sh).
  if (gen.family === "arduino" && gen.board !== "arduino-uno-r3" && !ESP32_RUNS.has(gen.board)) return null;
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(gen.files)) {
    if (gen.family === "stm32-hal" && !(path.startsWith("src/lab/") || path === "include/project_pins.h")) continue;
    const name = path === gen.main && gen.family === "arduino" ? "main.cpp" : (path.split("/").pop() ?? path);
    if (SOURCE.test(name)) files[name] = text;
  }
  return files;
}

export type QemuLimit =
  /** A part this engine has no model for: it stays still. */
  | { readonly kind: "part"; readonly part: string }
  /** The project's network links: QEMU has no radio. */
  | { readonly kind: "radio" }
  /** What the student's own code uses. */
  | { readonly kind: "code"; readonly uses: "adc" | "wifi" | "ble" | "idf" };

/** What an ESP32 project uses that QEMU does not have, to be said before compiling. */
export function qemuLimits(state: ProjectState, board: string, moduleOf: (id: string) => ModulePack | undefined): QemuLimit[] {
  const out: QemuLimit[] = [];
  for (const p of (state.parts ?? []).filter((x) => x.board === board)) {
    const module = moduleOf(p.module);
    if (!module) continue;
    if (!module.simulation.engines.includes("qemu-esp32s3")) out.push({ kind: "part", part: p.id });
  }
  const nodes = new Set((state.iot?.nodes ?? []).filter((n) => n.board === board).map((n) => n.id));
  if ((state.iot?.links ?? []).some((l) => nodes.has(l.from) || nodes.has(l.to))) out.push({ kind: "radio" });
  const code = state.code?.[board] ?? "";
  // C3.1: single reads (analogRead) have a model; continuous ones, by DMA, do not.
  if (/\banalogContinuous\w*\s*\(|\badc_continuous_\w+/.test(code)) out.push({ kind: "code", uses: "adc" });
  if (/#include\s*[<"](WiFi|esp_wifi|esp_now|HTTPClient|WiFiClient\w*)\.h/.test(code)) out.push({ kind: "code", uses: "wifi" });
  if (/#include\s*[<"](BLE\w*|NimBLE\w*)\.h/.test(code)) out.push({ kind: "code", uses: "ble" });
  if (/\bapp_main\s*\(/.test(code)) out.push({ kind: "code", uses: "idf" });
  return out;
}

/** Whether the board reads a voltage: a part on the ADC, or the student's own analogRead. An emulator
 * image older than the ADC's patch leaves such a program waiting before setup(). */
export const readsAdc = (state: ProjectState, board: string, moduleOf: (id: string) => ModulePack | undefined): boolean =>
  /\banalogRead\w*\s*\(/.test(state.code?.[board] ?? "") ||
  (state.parts ?? []).some((p) => p.board === board && moduleOf(p.module)?.signals.some((s) => s.needs === "adc" && p.pins[s.name]));
