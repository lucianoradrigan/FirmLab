// Línea P, P5: the program of each power block (packs/firmware/power/<block>/esp32-arduino/main.cpp),
// read when its page opens. tools/parts/build.sh power compiles them.
const PROGRAMS = import.meta.glob<string>("../../../../packs/firmware/power/*/esp32-arduino/main.cpp", { query: "?raw", import: "default" });

export const powerProgramPath = (block: string): string => `packs/firmware/power/${block}/esp32-arduino/main.cpp`;
export function loadPowerProgram(block: string): Promise<string> {
  const load = Object.entries(PROGRAMS).find(([path]) => path.endsWith(powerProgramPath(block)))?.[1];
  return load ? load() : Promise.reject(new Error(`no program for ${block}`));
}
