// Etapa 21.6: where each part's point goes on the board's still picture (the gallery render,
// src/assets/board-renders/<id>.webp), for the explorer's «mínima» level. The points are worked out
// once, by tools/board3d/still-points.ts, with the same camera that took the picture: each anchor
// through the camera's view-projection matrix to the canvas, as Stage3d#project places the 3D
// labels, then through the crop that renders.py makes. Pure and without imports, so the script
// runs it under Node as it is.

export type Vec3 = readonly [number, number, number];

/** A 4×4 matrix as three.js keeps it (`Matrix4.elements`, column by column): 16 numbers. */
export type Mat4 = readonly number[];

/** A point in normalised device coordinates (−1…1; z in −1…1 between the near and far planes). */
export interface Ndc {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * A point through the view-projection matrix (projectionMatrix × matrixWorldInverse), as
 * Vector3.project does; null behind the camera, where the division would flip it.
 */
export function projectNdc(m: Mat4, [x, y, z]: Vec3): Ndc | null {
  const e = (i: number) => m[i] ?? 0;
  const w = e(3) * x + e(7) * y + e(11) * z + e(15);
  if (!(w > 0)) return null;
  return {
    x: (e(0) * x + e(4) * y + e(8) * z + e(12)) / w,
    y: (e(1) * x + e(5) * y + e(9) * z + e(13)) / w,
    z: (e(2) * x + e(6) * y + e(10) * z + e(14)) / w,
  };
}

/** The point in the canvas's CSS pixels, as Stage3d#project (y grows downwards). */
export const toCanvas = (p: Ndc, size: { readonly w: number; readonly h: number }): { x: number; y: number } => ({
  x: ((p.x + 1) / 2) * size.w,
  y: ((1 - p.y) / 2) * size.h,
});

/**
 * The crop renders.py makes: the screenshot has `scale` pixels per CSS pixel (the device scale
 * factor), and the box x, y, w, h is in its pixels. Resizing afterwards keeps the fractions.
 */
export interface Crop {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** A canvas point as fractions (0–1) of the final picture's width and height. */
export const toPicture = (p: { readonly x: number; readonly y: number }, crop: Crop): { x: number; y: number } => ({
  x: (p.x * crop.scale - crop.x) / crop.w,
  y: (p.y * crop.scale - crop.y) / crop.h,
});

/** The file next to the picture: src/assets/board-renders/<id>.points.json. */
export interface StillPoints {
  readonly formato: 1;
  readonly board: string;
  /** Each part's point, as fractions of the picture (0–1), rounded to 4 decimals. */
  readonly points: Readonly<Record<string, { readonly x: number; readonly y: number }>>;
}

const round4 = (v: number) => Math.round(v * 1e4) / 1e4;
const inside = (v: number) => v >= 0 && v <= 1;

/** The points of a board's picture. A point behind the camera or outside the picture is left out. */
export function stillPoints(
  board: string,
  matrix: Mat4,
  anchors: Readonly<Record<string, Vec3>>,
  canvas: { readonly w: number; readonly h: number },
  crop: Crop,
): StillPoints {
  const points: Record<string, { x: number; y: number }> = {};
  for (const [id, at] of Object.entries(anchors)) {
    const ndc = projectNdc(matrix, at);
    if (!ndc || ndc.z < -1 || ndc.z > 1) continue;
    const p = toPicture(toCanvas(ndc, canvas), crop);
    if (inside(p.x) && inside(p.y)) points[id] = { x: round4(p.x), y: round4(p.y) };
  }
  return { formato: 1, board, points };
}

/** A points file as read from disk, or null when it is not one. */
export function readStillPoints(json: unknown): StillPoints | null {
  if (typeof json !== "object" || json === null) return null;
  const f = json as { formato?: unknown; board?: unknown; points?: unknown };
  if (f.formato !== 1 || typeof f.board !== "string" || typeof f.points !== "object" || f.points === null) return null;
  const points: Record<string, { x: number; y: number }> = {};
  for (const [id, p] of Object.entries(f.points as Record<string, unknown>)) {
    const q = p as { x?: unknown; y?: unknown } | null;
    if (typeof q?.x !== "number" || typeof q.y !== "number" || !inside(q.x) || !inside(q.y)) return null;
    points[id] = { x: q.x, y: q.y };
  }
  return { formato: 1, board: f.board, points };
}
