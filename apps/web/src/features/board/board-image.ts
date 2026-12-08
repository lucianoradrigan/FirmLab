import type { Board } from "@/domain/board";

// A pack's own picture (packs/boards/<id>/<image>), bundled as a URL. A board added through the
// API carries an absolute URL instead (/api/boards/<id>/files/…).
const PACK_IMAGES = import.meta.glob<string>("../../../../../packs/boards/*/*.{png,jpg,jpeg,svg,webp}", {
  eager: true,
  query: "?url",
  import: "default",
});

/** The board's top-view picture, if it has one. */
export function boardImage(board: Board): string | null {
  const src = board.image?.src;
  if (!src) return null;
  if (/^(https?:)?\//.test(src) || src.startsWith("blob:") || src.startsWith("data:")) return src;
  return PACK_IMAGES[`../../../../../packs/boards/${board.id}/${src}`] ?? null;
}
