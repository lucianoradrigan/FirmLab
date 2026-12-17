// Etapa 20.4: what the code generator copies into a project, loaded only when a student opens the
// generated code: the block library's source files and the NUCLEO template.
import type { Sources } from "@/domain/codegen/types";
import { BLOCKS } from "./block-registry";

const BLOCK_FILES = import.meta.glob<string>(
  [
    "../../../../packs/blocks/*/*.{c,h,py,proto,conf,yaml}",
    "../../../../packs/blocks/*/CMakeLists.txt",
    "../../../../packs/blocks/*/include/*.h",
  ],
  { query: "?raw", import: "default" },
);
const TEMPLATES = import.meta.glob<string>(
  ["../../../../packs/firmware/nucleo-g474re/platformio.ini", "../../../../packs/firmware/nucleo-g474re/src/main.c", "../../../../packs/firmware/nucleo-g474re/include/main.h"],
  { query: "?raw", import: "default" },
);

const BLOCK_PREFIX = "../../../../packs/blocks/";
const FIRMWARE_PREFIX = "../../../../packs/firmware/";

/** Builds the sources from already-read file maps (path under packs/ → text). Pure, for tests. */
export function sourcesFrom(blockFiles: Readonly<Record<string, string>>, templates: Readonly<Record<string, string>>): Sources {
  const byBlock = new Map<string, Record<string, string>>();
  for (const [path, text] of Object.entries(blockFiles)) {
    const rel = path.slice(path.indexOf("blocks/") + "blocks/".length);
    const [id = "", ...rest] = rel.split("/");
    const files = byBlock.get(id) ?? {};
    files[rest.join("/")] = text;
    byBlock.set(id, files);
  }
  return {
    blockMeta: (id) => BLOCKS.get(id),
    blockFiles: (id) => byBlock.get(id),
    template: (board, path) => {
      const key = Object.keys(templates).find((k) => k.endsWith(`firmware/${board}/${path}`));
      return key ? templates[key] : undefined;
    },
  };
}

let loaded: Promise<Sources> | null = null;

/** All of it, read once (about 120 small text files). */
export function loadSources(): Promise<Sources> {
  loaded ??= (async () => {
    const read = async (glob: Record<string, () => Promise<string>>, prefix: string) =>
      Object.fromEntries(await Promise.all(Object.entries(glob).map(async ([k, load]) => [k.replace(prefix, prefix.split("/").slice(-2).join("/")), await load()] as const)));
    return sourcesFrom(await read(BLOCK_FILES, BLOCK_PREFIX), await read(TEMPLATES, FIRMWARE_PREFIX));
  })();
  return loaded;
}
