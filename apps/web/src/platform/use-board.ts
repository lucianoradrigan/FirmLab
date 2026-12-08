import { createContext, use } from "react";
import type { Board } from "@/domain/board";
import { defaultBoard } from "./board-registry";

/**
 * The board the screens draw. Outside a board page it is the default board, so every existing
 * screen looks exactly as before (Etapa 2); #/boards/:boardId provides its own board, and the
 * board switcher of Etapa 3 will provide the chosen one.
 */
export const BoardContext = createContext<Board>(defaultBoard);

export const useBoard = (): Board => use(BoardContext);
