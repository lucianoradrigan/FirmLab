// Línea T, T6: the programs of the labs that run as a small project (labs/shared/ProjectPreview):
// the lab's own files in packs/firmware, read when the page asks for them.
const SOURCES = import.meta.glob<string>(
  ["../../../../packs/firmware/{arduino-uno-r3,esp32-arduino}/labs/OBJ-07/src/main.cpp", "../../../../packs/firmware/arduino-uno-r3/labs/UNO-07/{src/main.cpp,pi/main.py}"],
  { query: "?raw", import: "default" },
);

/** A lab's file under packs/firmware, "arduino-uno-r3/labs/OBJ-07/src/main.cpp". */
export function loadLabSource(path: string): Promise<string> {
  const load = SOURCES[`../../../../packs/firmware/${path}`];
  return load ? load() : Promise.reject(new Error(`no lab source ${path}`));
}
