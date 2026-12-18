// Etapa 23.3: each part's examples (packs/firmware/parts/<part>/<framework>/main.cpp|py), read
// when a part's page asks for them, and the Uno examples' compiled .hex (make parts-fixtures),
// which «Pruébalo» runs in avr8js without the runner.
import { FRAMEWORKS, type Framework } from "@firmlab/pack-schema/variants";

const SOURCES = import.meta.glob<string>("../../../../packs/firmware/parts/*/*/main.{cpp,py}", { query: "?raw", import: "default" });
const HEX = import.meta.glob<string>("../../../../packages/sim-core/fixtures/parts/*.hex", { query: "?url", import: "default", eager: true });

const isFramework = (s: string): s is Framework => (FRAMEWORKS as readonly string[]).includes(s);

/** part → framework → loader of its example's source. */
const BY_PART = new Map<string, Map<Framework, () => Promise<string>>>();
for (const [path, load] of Object.entries(SOURCES)) {
  const m = /parts\/([^/]+)\/([^/]+)\/main\.(?:cpp|py)$/.exec(path);
  if (!m?.[1] || !m[2] || !isFramework(m[2])) continue;
  const frameworks = BY_PART.get(m[1]) ?? new Map<Framework, () => Promise<string>>();
  frameworks.set(m[2], load);
  BY_PART.set(m[1], frameworks);
}

/** The frameworks a part has an example in, in FRAMEWORKS order. */
export function exampleFrameworks(part: string): Framework[] {
  const fws = BY_PART.get(part);
  return fws ? FRAMEWORKS.filter((f) => fws.has(f)) : [];
}

export function loadExample(part: string, framework: Framework): Promise<string> | null {
  return BY_PART.get(part)?.get(framework)?.() ?? null;
}

/** The URL of the Uno example's .hex, if it was compiled. */
export function exampleHex(part: string): string | undefined {
  const key = Object.keys(HEX).find((k) => k.endsWith(`/parts/${part}.hex`));
  return key ? HEX[key] : undefined;
}

/** Where each framework's example runs: the board and its file name. */
export const EXAMPLE_BOARD: Readonly<Record<Framework, { board: string; file: string }>> = {
  "arduino-avr": { board: "arduino-uno-r3", file: "main.cpp" },
  "esp32-arduino": { board: "esp32-s3-devkitc1", file: "main.cpp" },
  "esp32-idf": { board: "esp32-s3-devkitc1", file: "main.c" },
  "stm32-arduino": { board: "nucleo-g474re", file: "main.cpp" },
  "stm32-hal": { board: "nucleo-g474re", file: "main.c" },
  "rpi-python": { board: "raspberry-pi-5", file: "main.py" },
};
