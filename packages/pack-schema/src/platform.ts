import * as z from "zod/mini";
import { type BoardPack, BoardPartSchema } from "./board.ts";
import { TRACK_IDS } from "./constants.ts";
import { kitToBoard, levelOf, readKit } from "./kit.ts";
import type { McuPack } from "./mcu.ts";

/**
 * A board kit kept in git (packs/boards/<id>/ with `"kit": 1` in board.json), and what only a
 * board in git can add: `platform.json` next to it, with the tracks its lessons belong to, the
 * callouts drawn on its 3D model, its display names and its firmware pack (Etapa 11.1: the
 * Arduino Uno R3 is the first). A kit copied into packs/boards without platform.json is a board
 * with no lessons, like one added through the wizard.
 */
export const PlatformExtrasSchema = z.strictObject({
  $comment: z.optional(z.string()),
  display: z.optional(z.strictObject({ short: z.string(), variant: z.string(), family: z.string() })),
  tracks: z._default(z.array(z.enum(TRACK_IDS)), []),
  /** Callouts; a part without `anchor` takes the kit's anchor of the same `part` id. */
  parts: z._default(z.array(BoardPartSchema), []),
  firmware: z.optional(z.strictObject({ pack: z.string(), platformioBoard: z.optional(z.string()) })),
});

export type PlatformExtras = z.infer<typeof PlatformExtrasSchema>;

/** The Board a kit in git produces: the kit's own (kitToBoard) plus its platform.json. */
export function gitKitBoard(
  id: string,
  boardJson: unknown,
  pinsCsv: string,
  platform: unknown,
  mcus: ReadonlyMap<string, McuPack>,
  url: (path: string) => string,
): BoardPack {
  const read = readKit(boardJson, pinsCsv);
  if (!read) throw new Error(`Board kit packs/boards/${id} does not read (check it with the wizard or kit.test.ts)`);
  if (read.kit.id !== id) throw new Error(`Board kit packs/boards/${id} has id "${read.kit.id}"; it must match its folder`);
  const mcu = mcus.get(read.kit.mcu);
  if (!mcu) throw new Error(`Board kit ${id}: no MCU pack "${read.kit.mcu}" in packs/mcus`);
  const parsed = PlatformExtrasSchema.safeParse(platform ?? {});
  if (!parsed.success) throw new Error(`Invalid packs/boards/${id}/platform.json:\n${z.prettifyError(parsed.error)}`);
  const extras = parsed.data;
  const base = kitToBoard(read.kit, read.pins, mcu, levelOf(read.kit, mcu).level, url);
  const anchors = new Map((read.kit.anchors ?? []).map((a) => [a.part, a.at] as const));
  return {
    ...base,
    ...(extras.display ? { display: extras.display } : {}),
    tracks: extras.tracks,
    parts: extras.parts.map((p) => {
      const anchor = p.anchor ?? anchors.get(p.id);
      return anchor ? { ...p, anchor } : p;
    }),
    ...(extras.firmware ? { firmware: extras.firmware } : {}),
  };
}
