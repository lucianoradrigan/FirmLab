import type { DataRouter } from "react-router";
import { boardStore } from "@/platform/board-store";
import { getBoard } from "@/platform/board-registry";
import { boardInPath, boardInSearch, BOARD_PARAM, searchWithBoard } from "@/platform/board-url";

/**
 * Keeps ?board= in the URL in step with the active board, the way ?lang= follows the language.
 * A URL that names another board (a board's page, a shared link) wins and becomes the active board;
 * a URL without one gets the active board's id. On a board's page, switching board (the header's
 * menu) opens the new board's page.
 */
export function syncBoardWithUrl(router: DataRouter): void {
  const settled = () => router.state.initialized && router.state.navigation.state === "idle";
  /** Puts the active board into the current URL (no new history entry), once the router is idle. */
  const write = () => {
    if (!settled()) return;
    // Not from inside a click or the router's own update: a link's navigation may be starting.
    queueMicrotask(() => {
      if (!settled()) return;
      const { location } = router.state;
      const id = boardStore.get().id;
      const page = boardInPath(location.pathname);
      const pathname = page && page !== id && getBoard(page) ? `/boards/${id}` : location.pathname;
      if (pathname === location.pathname && new URLSearchParams(location.search).get(BOARD_PARAM) === id) return;
      void router.navigate(
        { pathname, search: searchWithBoard(location.search, id), hash: location.hash },
        { replace: true, preventScrollReset: true },
      );
    });
  };
  /** After a navigation: a URL naming another board switches to it, else it gets ours. */
  const read = () => {
    if (router.state.navigation.state !== "idle") return;
    const { pathname, search } = router.state.location;
    const asked = boardInPath(pathname) ?? boardInSearch(search);
    if (asked && asked !== boardStore.get().id && getBoard(asked)) boardStore.set(asked);
    else write();
  };
  router.subscribe(read);
  boardStore.subscribe(write);
  read();
}
