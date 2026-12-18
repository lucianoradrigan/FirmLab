import type { GeneratedBoard } from "./types";

// Etapa 20.4: a generated project, as the runner's POST /api/build takes it (lab "PROYECTO"): flat
// source names, the Uno sketch as main.cpp and the NUCLEO's files beside project.c. The ESP-IDF
// projects build with idf.py (tools/codegen/build-examples.sh); the Pi's program needs no build.

export const PROJECT_LAB = "PROYECTO";
const SOURCE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,63}\.(?:c|cpp|h|hpp)$/;

export function runnerFiles(gen: GeneratedBoard): Record<string, string> | null {
  if (gen.family !== "arduino" && gen.family !== "stm32-hal") return null;
  // Etapa 22: the runner builds generated sketches only for the Uno; Arduino-ESP32 and STM32duino
  // projects build with their platformio.ini (tools/codegen/build-examples.sh).
  if (gen.family === "arduino" && gen.board !== "arduino-uno-r3") return null;
  const files: Record<string, string> = {};
  for (const [path, text] of Object.entries(gen.files)) {
    if (gen.family === "stm32-hal" && !(path.startsWith("src/lab/") || path === "include/project_pins.h")) continue;
    const name = path === gen.main && gen.family === "arduino" ? "main.cpp" : (path.split("/").pop() ?? path);
    if (SOURCE.test(name)) files[name] = text;
  }
  return files;
}
