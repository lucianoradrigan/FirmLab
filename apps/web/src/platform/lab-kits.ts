import type { LabKit } from "@firmlab/pack-schema/lab-kit";

// Línea P, P6: the labs' kits (packs/lab-kits), each loaded when its lab opens. The files are checked
// against their schema and against the programs in content/lab-kits.test.ts, not in the browser.
const KITS = import.meta.glob<LabKit>("../../../../packs/lab-kits/*.json", { import: "default" });
const DATA = import.meta.glob<string>("../../../../packs/lab-kits/data/*.csv", { query: "?raw", import: "default" });
const EVIDENCE = import.meta.glob<string>("../../../../packs/lab-kits/evidence/*.txt", { query: "?raw", import: "default" });
const SOURCES = import.meta.glob<string>(
  [
    "../../../../packs/firmware/esp32-arduino/labs/{MOD,POT}-*/src/main.cpp",
    "../../../../packs/firmware/arduino-uno-r3/labs/SYS-*/src/main.cpp",
    "../../../../packs/blocks/{firmlab-i2c,bme688,bmi270,bmm350,fxl6408,firmlab-sdcard}/{*.c,example/*}",
  ],
  { query: "?raw", import: "default" },
);
const IDF = import.meta.glob<string>("../../../../packs/firmware/esp-idf/labs/*/{CMakeLists.txt,sdkconfig.defaults,main/*}", { query: "?raw", import: "default" });

export interface LoadedKit {
  readonly kit: LabKit;
  readonly csv: string;
  readonly evidence: string;
}
const inFolder = (files: Readonly<Record<string, () => Promise<string>>>, end: string): Promise<string> => {
  const load = Object.entries(files).find(([path]) => path.endsWith(`/${end}`))?.[1];
  return load ? load() : Promise.reject(new Error(`missing ${end}`));
};

export const KIT_IDS: readonly string[] = Object.keys(KITS).map((path) => path.split("/").at(-1)!.replace(".json", ""));
export const hasKit = (id: string): boolean => KIT_IDS.includes(id);

export async function loadKit(id: string): Promise<LoadedKit> {
  const load = KITS[`../../../../packs/lab-kits/${id}.json`];
  if (!load) throw new Error(`no kit for ${id}`);
  const [kit, csv, evidence] = await Promise.all([load(), inFolder(DATA, `data/${id}.csv`), inFolder(EVIDENCE, `evidence/${id}.txt`)]);
  return { kit, csv, evidence };
}
export const loadKitSource = (file: string): Promise<string> => inFolder(SOURCES, file);

/** The same program for ESP-IDF: its project's files by their path, or nothing if the lab has none. */
export const hasIdf = (id: string): boolean => Object.keys(IDF).some((path) => path.includes(`/labs/${id}/`));
export async function loadIdf(id: string): Promise<Record<string, string>> {
  const mark = `/labs/${id}/`;
  const files = Object.entries(IDF).filter(([path]) => path.includes(mark));
  return Object.fromEntries(await Promise.all(files.map(async ([path, load]) => [path.slice(path.indexOf(mark) + mark.length), await load()] as const)));
}
