import { useTranslation } from "react-i18next";
import { useSyncExternalStore } from "react";
import { data, type LoaderFunctionArgs, Navigate, useLoaderData } from "react-router";
import { BoardPage } from "@/features/board/BoardPage";
import { getBoard } from "@/platform/board-registry";
import { boardStore } from "@/platform/board-store";
import { refreshUserBoards, userBoards } from "@/platform/user-boards";
import type { RouteErrorReason } from "../route-errors";

// Lazy route module: one board pack (#/boards/:boardId). A new board is a new pack, not a new route.
// Opening a board's page makes it the active board: the header, the labs and every other screen
// then show the same board as the page.
export async function loader({ params }: LoaderFunctionArgs) {
  const boardId = params.boardId ?? "";
  // A board added through the web may not be listed yet on a fresh visit: ask the API once.
  if (!getBoard(boardId)) await refreshUserBoards();
  if (!getBoard(boardId))
    throw data({ reason: "noBoard", id: boardId } satisfies RouteErrorReason, { status: 404 });
  boardStore.set(boardId);
  return { boardId };
}

export function Component() {
  const { boardId } = useLoaderData<typeof loader>();
  const { t } = useTranslation();
  // Re-read on every render: a board removed on this page leaves for the gallery.
  const board = useSyncExternalStore(userBoards.subscribe, () => getBoard(boardId), () => getBoard(boardId));
  if (!board) return <Navigate to="/boards" replace />;
  return (
    <>
      <title>{t("titles.board", { name: board.name })}</title>
      <BoardPage board={board} />
    </>
  );
}
