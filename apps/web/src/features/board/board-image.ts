import type { Board } from "@/domain/board";
import { boardRender } from "./board-render";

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

export type ThumbSource = { readonly kind: "render" | "photo"; readonly src: string } | { readonly kind: "drawing" };

/**
 * What a board's picture shows (Etapa 13.3), best first: the image of its 3D model, its pack's
 * photo, else a drawing made from the pack. A board added by a user has no 3D image, so it shows
 * its photo or the drawing.
 */
export function thumbSource(board: Board): ThumbSource {
  const render = boardRender(board);
  if (render) return { kind: "render", src: render };
  const photo = boardImage(board);
  return photo ? { kind: "photo", src: photo } : { kind: "drawing" };
}
