// H.3: el proyecto «IM-V2 con sus tres sensores del bus I²C», generado por FirmLab tal cual.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { it } from "vitest";
import { sourcesFrom } from "@/platform/codegen-sources";
import { catalog } from "@/platform/module-registry";
import { generateProject, projectFiles } from "@/domain/codegen/generate";

const BLOCKS = import.meta.glob<string>(
  ["../firmlab-main/packs/blocks/*/*.{c,h,py,proto,conf,yaml}", "../firmlab-main/packs/blocks/*/CMakeLists.txt", "../firmlab-main/packs/blocks/*/include/*.h"],
  { query: "?raw", import: "default", eager: true },
);
const TEMPLATES = import.meta.glob<string>(
  ["../firmlab-main/packs/firmware/nucleo-g474re/platformio.ini", "../firmlab-main/packs/firmware/nucleo-g474re/src/main.c", "../firmlab-main/packs/firmware/nucleo-g474re/include/main.h"],
  { query: "?raw", import: "default", eager: true },
);

const bus = { SDA: "GPIO42", SCL: "GPIO2" };
const state = {
  boards: ["im-v2"], links: [], increments: [],
  parts: [
    { id: "p1", module: "bme688", board: "im-v2", pins: bus, address: 0x76 },
    { id: "p2", module: "bmi270", board: "im-v2", pins: { SDx: "GPIO42", SCx: "GPIO2" }, address: 0x68 },
    { id: "p3", module: "bmm350", board: "im-v2", pins: bus, address: 0x14 },
  ],
};

it("genera el proyecto", () => {
  const src = sourcesFrom(BLOCKS, TEMPLATES);
  console.log("archivos de bloques", Object.keys(BLOCKS).length);
  const r = generateProject(state as never, catalog, src, { name: "IM-V2 sensores", moduleText: (m: { name: string }) => m.name });
  if (!r.ok) throw new Error(r.errors.join(", "));
  const out = "/tmp/banco-sesion/generado";
  for (const [path, text] of Object.entries(projectFiles("IM-V2 sensores", r.boards))) {
    const file = join(out, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  console.log(JSON.stringify(r.boards.map((b) => ({ board: b.board, main: b.main, files: Object.keys(b.files).length, notes: b.notes }))));
});
