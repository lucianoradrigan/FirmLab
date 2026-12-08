import type { Board } from "@/domain/board";

// A picture of the board's own 3D model (src/assets/board-renders/<id>.webp), made by
// tools/board3d/renders.sh from the guide itself. Boards without one keep their drawing.
const RENDERS = import.meta.glob<string>("../../assets/board-renders/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

export const boardRender = (board: Board): string | null =>
  RENDERS[`../../assets/board-renders/${board.id}.webp`] ?? null;
