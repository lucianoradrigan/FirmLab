// The active board rides in the URL as ?board=<id> (#/lessons/02?board=esp32-s3-devkitc1), like the
// language: a shared link opens on the board it was shared from. Pure: the router glue is in
// app/board-url-sync.ts.

export const BOARD_PARAM = "board";

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A well-formed board id from a search string, if any (whether the board exists is the store's). */
export function boardInSearch(search: string): string | undefined {
  const asked = new URLSearchParams(search).get(BOARD_PARAM);
  return asked && ID.test(asked) ? asked : undefined;
}

/** The board a full URL asks for: #/boards/<id> first (the page of a board), then ?board=. */
export function boardInUrl(href: string): string | undefined {
  if (!href) return undefined;
  let hash: string;
  try {
    hash = new URL(href).hash;
  } catch {
    return undefined;
  }
  const route = hash.replace(/^#/, "");
  const [path = "", search = ""] = route.split("?", 2);
  return boardInPath(path) ?? boardInSearch(search ? `?${search}` : "");
}

/** The board a route is about: #/boards/<id> (not "new", the Add-a-board wizard). */
export function boardInPath(pathname: string): string | undefined {
  const id = /^\/boards\/([^/]+)\/?$/.exec(pathname)?.[1];
  return id && id !== "new" && ID.test(id) ? id : undefined;
}

/** A router search string carrying the board, every other parameter kept in its place. */
export function searchWithBoard(search: string, boardId: string): string {
  const params = new URLSearchParams(search);
  params.set(BOARD_PARAM, boardId);
  return `?${params.toString()}`;
}
