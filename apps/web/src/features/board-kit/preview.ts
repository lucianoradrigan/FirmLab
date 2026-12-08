import { BoardKitSchema, kitToBoard, type KitPin } from "@embedded-ia/pack-schema/kit";
import type { Board } from "@/domain/board";
import { MCUS } from "@/platform/mcu-registry";
import type { KitDraft } from "./draft";

/**
 * The draft as the platform will draw it, once board.json parses and names a known MCU: the
 * pinout and the 3D model preview read it. Pictures come from the files being uploaded.
 */
export function previewBoard(draft: KitDraft, pins: readonly KitPin[], urls: Readonly<Record<string, string>>): Board | null {
  const parsed = BoardKitSchema.safeParse(draft.board);
  const mcu = parsed.success ? MCUS.get(parsed.data.mcu) : undefined;
  if (!parsed.success || !mcu || !pins.length) return null;
  const board = kitToBoard(parsed.data, pins, mcu, "catalog", (path) => urls[path] ?? "");
  // A STEP model is converted on the server: until then the preview draws the generic board.
  const model = parsed.data.model?.file;
  return model && /\.glb$/i.test(model) ? board : { ...board, model3d: { procedural: "generic-board" } };
}
