import { useSyncExternalStore } from "react";
import { createPersistentStore } from "@/lib/storage";
import type { Board } from "@/domain/board";
import { BOARDS, defaultBoard, getBoard } from "./board-registry";
import { boardInUrl } from "./board-url";
import { userBoards } from "./user-boards";

// The active board: one per browser, and in every URL as ?board= (app/board-url.ts), so a copied
// link opens on the same board. Every screen reads it from here (useActiveBoard), never a pack or an
// ESP32 constant of its own: the ESLint rule in eslint.config.ts keeps it that way. An unknown or
// stale id (a pack that was removed) falls back to the default board.
const raw = createPersistentStore<unknown>("embedded-ia-board", defaultBoard.id);

// A link that names a board opens on it, before the first loader runs. A board added through the
// API is not listed yet: its id is kept and resolves once the list arrives.
const asked = boardInUrl(globalThis.location?.href ?? "");
if (asked) raw.set(asked);

const read = (): Board => {
  const id = raw.get();
  return (typeof id === "string" ? getBoard(id) : undefined) ?? defaultBoard;
};

// The choice is re-read when the reader picks a board and when the API's boards arrive (a board
// added through the web, chosen in an earlier visit, is the default board until then).
const subscribe = (listener: () => void) => {
  const a = raw.subscribe(listener);
  const b = userBoards.subscribe(listener);
  return () => {
    a();
    b();
  };
};

export const boardStore = {
  get: read,
  subscribe,
  set: (id: string) => {
    if (!getBoard(id)) throw new Error(`No board pack "${id}"`);
    raw.set(id);
  },
};

/** The active board (outside React: loaders). */
export const activeBoard = (): Board => boardStore.get();

/**
 * The active board. The layout puts it in BoardContext, so screens draw `useBoard()`; only a
 * preview of a board being written (the Add-a-board wizard) provides another one.
 */
export const useActiveBoard = (): Board =>
  useSyncExternalStore(boardStore.subscribe, boardStore.get, boardStore.get);

let listed: { readonly from: object; readonly list: readonly Board[] } = { from: {}, list: [] };

/** Every board the reader can pick: the packs, then the boards added through the API. */
export const listBoards = (): readonly Board[] => {
  const state = userBoards.get();
  if (listed.from !== state) listed = { from: state, list: [...BOARDS.values(), ...state.boards.values()] };
  return listed.list;
};

/** Every board the reader can pick, as a React subscription. */
export const useBoardList = (): readonly Board[] =>
  useSyncExternalStore(userBoards.subscribe, listBoards, listBoards);

/** Whether this reader may add and remove boards (the server's BOARDS_EDITORS). */
export const useCanEditBoards = (): boolean =>
  useSyncExternalStore(
    userBoards.subscribe,
    () => userBoards.get().canEdit,
    () => false,
  );
