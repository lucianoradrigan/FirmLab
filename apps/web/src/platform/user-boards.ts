// Boards added through the API (#/boards/new): fetched at start-up and after every change, kept
// in this browser for offline visits, and turned into the same Board the packs produce. A board
// whose kit no longer reads, or whose MCU pack is gone, is left out.
import { kitToBoard, type KitLevel, readKit } from "@firmlab/pack-schema/kit";
import * as z from "zod/mini";
import { env } from "@/config/env";
import type { Board } from "@/domain/board";
import { createLogger } from "@/lib/logger";
import { createPersistentStore } from "@/lib/storage";
import { MCUS } from "./mcu-registry";
import { hasOwnServices } from "./services";

const log = createLogger("user-boards");

const StoredBoard = z.object({
  id: z.string(),
  board: z.unknown(),
  pinsCsv: z.string(),
  files: z.array(z.string()),
  level: z.nullable(z.enum(["catalog", "simulated", "emulated"])),
});
const Listing = z.object({ boards: z.array(StoredBoard), canEdit: z.boolean() });
export type StoredBoard = z.infer<typeof StoredBoard>;
type Listing = z.infer<typeof Listing>;

/** Where a kit's file is served. */
export const kitFileUrl = (id: string, path: string) =>
  `${env.apiBase}/boards/${encodeURIComponent(id)}/files/${path.split("/").map(encodeURIComponent).join("/")}`;

export function toBoard(stored: StoredBoard): Board | null {
  const read = readKit(stored.board, stored.pinsCsv);
  const mcu = read && MCUS.get(read.kit.mcu);
  if (!read || !mcu || !stored.level) return null;
  return kitToBoard(read.kit, read.pins, mcu, stored.level satisfies KitLevel, (path) => kitFileUrl(stored.id, path));
}

const cache = createPersistentStore<unknown>("firmlab-user-boards", { boards: [], canEdit: false });

interface State {
  readonly boards: ReadonlyMap<string, Board>;
  /** Whether this reader may add and remove boards (the server's BOARDS_EDITORS). */
  readonly canEdit: boolean;
  /** Whether the API answered since the page opened (false: offline, or no API). */
  readonly live: boolean;
}

function stateOf(raw: unknown, live: boolean): State {
  const parsed = Listing.safeParse(raw);
  const listing: Listing = parsed.success ? parsed.data : { boards: [], canEdit: false };
  const boards = new Map<string, Board>();
  for (const stored of listing.boards) {
    const board = toBoard(stored);
    if (board) boards.set(board.id, board);
    else log.warn("board left out: its kit does not read", { id: stored.id });
  }
  return { boards, canEdit: live && listing.canEdit, live };
}

let state: State = stateOf(cache.get(), false);
const listeners = new Set<() => void>();

export const userBoards = {
  get: (): State => state,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

/** Ask the API again; keeps the last list when it does not answer. */
export async function refreshUserBoards(): Promise<void> {
  if (!hasOwnServices()) return;
  try {
    const response = await fetch(`${env.apiBase}/boards`, { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`status ${response.status}`);
    const raw: unknown = await response.json();
    if (!Listing.safeParse(raw).success) throw new Error("unexpected shape");
    cache.set(raw);
    state = stateOf(raw, true);
    listeners.forEach((l) => l());
  } catch (error) {
    log.info("boards API not available", { error: String(error) });
  }
}
