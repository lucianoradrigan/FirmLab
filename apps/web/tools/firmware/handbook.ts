import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, posix, sep } from "node:path";
import type { FirmwareEnv } from "./collect.ts";

// The course handbook's lab projects (packs/courses/firmware-v9/source/lab_projects/09_expanded):
// one folder per lab, ESP-IDF (ESP-21/main/main.c), a Cube integration module (ST-21/main.c) or a
// Raspberry Pi Python program (RPI-21/main.py, shown read-only). Each becomes an environment of the
// code reader named after its folder, so a lesson names it with `code: "ESP-21"`. Only the sources
// are shown; the README's title is the environment's summary. `extra` adds folders outside
// 09_expanded under a name of their own (06_rpi_gateway → RPI-GW). `fixes` (packs/firmware/handbook-fixes)
// holds the corrected version of a file that does not build, on the same path: it is the one shown.

const LAB = /^(ESP|ST|RPI|INT|UNO)-\d+$/;
const SOURCE = /\.(c|h|cpp|hpp|py)$/;

const toPosix = (p: string) => p.split(sep).join(posix.sep);
const countLines = (text: string) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

function sources(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => SOURCE.test(f) && statSync(join(dir, f)).isFile())
    .map(toPosix)
    .sort((a, b) => Number(!/main\.(c|cpp|py)$/.test(a)) - Number(!/main\.(c|cpp|py)$/.test(b)) || a.localeCompare(b));
}

/** Every handbook lab with C sources, in folder order. */
export function collectHandbookLabs(root: string, extra: Readonly<Record<string, string>> = {}, fixes?: string): FirmwareEnv[] {
  if (!existsSync(root)) return [];
  const labs: [env: string, dir: string][] = readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && LAB.test(d.name))
    .map((d): [string, string] => [d.name, join(root, d.name)])
    .sort((a, b) => a[0].localeCompare(b[0]));
  for (const [env, dir] of Object.entries(extra)) if (existsSync(dir)) labs.push([env, dir]);
  return labs.flatMap(([env, dir]) => {
      const files = sources(dir).map((f) => {
        const fixed = fixes ? join(fixes, env, f) : "";
        const text = readFileSync(fixed && existsSync(fixed) ? fixed : join(dir, f), "utf8");
        return { path: `${env}/${f}`, role: "lab" as const, group: env, lines: countLines(text), text };
      });
      if (files.length === 0) return [];
      const readme = join(dir, "README.md");
      const about = existsSync(readme) ? (/^#\s+(.+)$/m.exec(readFileSync(readme, "utf8"))?.[1]?.trim() ?? env) : env;
      return [{ env, about, files }];
    });
}

// Etapa 16.4: the block library (packs/blocks/<id>, docs/bloques.md). Each block becomes an
// environment "BLK-<id>" with the files a project receives and its example; a Python block's
// example (example/main.py) is flattened to main.py, so the Pi's Pyodide runs it as the entry.
const BLOCK_SOURCE = /\.(c|h|py|proto|conf|yaml)$/;

/** Every block of the library, as a code-reader environment named "BLK-<id>". */
export function collectBlocks(root: string): FirmwareEnv[] {
  if (!existsSync(root)) return [];
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(root, d.name, "block.json")))
    .map((d) => d.name)
    .sort()
    .flatMap((id) => {
      const dir = join(root, id);
      const block = JSON.parse(readFileSync(join(dir, "block.json"), "utf8")) as {
        name: { en: string };
        files: string[];
        example: string;
        language: string;
      };
      const env = `BLK-${id}`;
      const shown = [block.example, ...block.files.filter((f) => f !== block.example)].filter((f) => BLOCK_SOURCE.test(f));
      const files = shown.map((f) => {
        const text = readFileSync(join(dir, f), "utf8");
        const path = block.language === "python" && f === block.example ? posix.basename(f) : f;
        return { path: `${env}/${path}`, role: "lab" as const, group: env, lines: countLines(text), text };
      });
      return files.length ? [{ env, about: block.name.en, files }] : [];
    });
}
