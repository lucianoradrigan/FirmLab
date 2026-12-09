// The block library (packs/blocks/<id>/block.json, Etapa 16.2), validated once at start-up: what
// an IoT node can add (Etapa 16.6). The code itself reaches the code reader as BLK-<id>.
import { type BlockPack, BlockPackSchema } from "@firmlab/pack-schema/block";
import * as z from "zod/mini";

const PACKS = import.meta.glob<unknown>("../../../../packs/blocks/*/block.json", { eager: true, import: "default" });

export function loadBlocks(packs: Readonly<Record<string, unknown>>): ReadonlyMap<string, BlockPack> {
  const blocks = new Map<string, BlockPack>();
  for (const [path, json] of Object.entries(packs)) {
    const parsed = BlockPackSchema.safeParse(json);
    if (!parsed.success) throw new Error(`Invalid block ${path}:\n${z.prettifyError(parsed.error)}`);
    blocks.set(parsed.data.id, parsed.data);
  }
  return blocks;
}

export const BLOCKS = loadBlocks(PACKS);

/** The blocks written for a board, by id. */
export const blocksFor = (board: string): readonly BlockPack[] =>
  [...BLOCKS.values()].filter((b) => b.boards.includes(board)).sort((a, b) => a.id.localeCompare(b.id));
