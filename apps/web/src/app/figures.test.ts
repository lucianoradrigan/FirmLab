import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import { COLEGIO_PROJECT_IDS } from "@/content/colegio/ids";
import { GUIDED_IDS } from "@/content/guided";
import { trackLessonsQuery } from "@/content/queries";
import { TRACKS } from "@/content/tracks";
import { BLOCKS } from "@/platform/block-registry";
import { listBoards } from "@/platform/board-store";
import { MODULES } from "@/platform/module-registry";
import { PROTOCOLS } from "@/platform/protocol-registry";
import { SENSOR_MODELS } from "@/platform/sensor-model-registry";

// The table «Cifras» of docs/avance.md is written by this file, never by hand: `make figures`
// counts everything again. Here, the content's rows must be the ones the web has now; the rows of
// tests and size come from `make figures` (FIGURES_TESTS, FIGURES_BUILD) and are kept otherwise.
const FILE = resolve(__dirname, "../../../../docs/avance.md");
const START = "<!-- cifras: las escribe `make figures` -->\n";
const END = "<!-- /cifras -->\n";

const count = <T>(items: Iterable<T>, by: (item: T) => string): string =>
  Object.entries([...items].reduce<Record<string, number>>((n, i) => ({ ...n, [by(i)]: (n[by(i)] ?? 0) + 1 }), {}))
    .map(([k, n]) => `${n} ${k}`)
    .join(", ");

it("docs/avance.md has the figures of today's content (after a change: make figures)", async () => {
  const lessons = (await Promise.all(TRACKS.filter((tr) => !tr.planned).map((tr) => trackLessonsQuery(tr.id, "es").queryFn?.({} as never)))).flat();
  const written = lessons.filter((l) => l !== undefined && l.status !== "planned");
  const labs = new Set([...written.map((l) => l?.id ?? ""), ...COLEGIO_PROJECT_IDS]);
  const text = readFileSync(FILE, "utf8");
  const [before, rest] = text.split(START) as [string, string];
  const [table, after] = rest.split(END) as [string, string];
  const kept = (what: string, now: string | undefined) => now || (table.match(new RegExp(`^\\| ${what} \\| (.*) \\|$`, "m"))?.[1] ?? "");
  const languages = { "c-esp-idf": "en C para ESP‑IDF", python: "en Python", config: "de configuración" } as Record<string, string>;
  const rows: readonly [string, string][] = [
    ["Placas", `${listBoards().length}: ${listBoards().map((b) => b.name).join(", ")}`],
    ["Labs", `${labs.size} distintos, ${COLEGIO_PROJECT_IDS.length} de ellos de Colegio; ${[...labs].filter((id) => GUIDED_IDS.has(id)).length} escritos paso a paso`],
    ["Bloques", `${BLOCKS.size}: ${count(BLOCKS.values(), (b) => languages[b.language] ?? b.language)}`],
    ["Piezas del catálogo", String(MODULES.size)],
    ["Protocolos", `${PROTOCOLS.size} fichas`],
    ["Modelos de sensor", `${SENSOR_MODELS.size}: ${count(SENSOR_MODELS.values(), (m) => (m.synthetic ? "sintéticos" : "medidos en una placa real"))}`],
    ["Pruebas", kept("Pruebas", process.env.FIGURES_TESTS)],
    ["Build de la web", kept("Build de la web", process.env.FIGURES_BUILD)],
  ];
  const wanted = `\n| Qué | Cuánto |\n|---|---|\n${rows.map((r) => `| ${r.join(" | ")} |\n`).join("")}\n`;
  if (process.env.UPDATE_FIGURES) writeFileSync(FILE, before + START + wanted + END + after);
  else expect(table).toBe(wanted);
});
