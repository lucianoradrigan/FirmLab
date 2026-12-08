// A chip package as plain boxes and balls (Etapa 14.4), so its geometry is tested without a GPU:
// the descent builds meshes from these pieces. Millimetres, the package centred on x and z, its
// seating plane at y = 0 and its length along x. Drawn to the datasheet's nominal sizes when the
// chip pack gives them (`bodyMm`, `pitchMm`); a package no public drawing describes is drawn
// schematic, and its text says so.
import type { ChipPackage } from "@/domain/chip";

export type PieceMaterial = "body" | "lead" | "substrate" | "ball" | "die" | "spreader" | "interposer" | "mark";
/** What moves when the package opens: the base stays, the lid lifts off, the top die lifts a little. */
export type PieceGroup = "base" | "lid" | "top";

export interface Piece {
  readonly shape: "box" | "ball";
  /** Box: width (x), height (y), depth (z). Ball: the diameter in all three. */
  readonly size: readonly [number, number, number];
  /** The piece's centre. */
  readonly at: readonly [number, number, number];
  readonly material: PieceMaterial;
  readonly group: PieceGroup;
}

export interface PackageModel {
  readonly pieces: readonly Piece[];
  /** Footprint (x, z) and top, for framing the camera. */
  readonly length: number;
  readonly width: number;
  readonly top: number;
  /** Where the die sits once the lid is off (its top face), for the floor plan to rise from. */
  readonly dieY: number;
  /** Drawn to the datasheet's sizes, or schematic. */
  readonly toScale: boolean;
}

const box = (
  size: readonly [number, number, number],
  at: readonly [number, number, number],
  material: PieceMaterial,
  group: PieceGroup = "base",
): Piece => ({ shape: "box", size, at, material, group });

const ball = (d: number, at: readonly [number, number, number]): Piece => ({
  shape: "ball",
  size: [d, d, d],
  at,
  material: "ball",
  group: "base",
});

/** A moulded body split in a base (60 %) and a lid (40 %) that lifts off, with the pin-1 mark. */
function moulded(l: number, w: number, h: number, y0: number, mark: readonly [number, number]): Piece[] {
  const base = h * 0.6;
  const lid = h - base;
  return [
    box([l, base, w], [0, y0 + base / 2, 0], "body"),
    box([l * 0.5, 0.05, w * 0.45], [0, y0 + base - 0.02, 0], "die"),
    box([l, lid, w], [0, y0 + base + lid / 2, 0], "body", "lid"),
    box([Math.min(l, w) * 0.08, 0.02, Math.min(l, w) * 0.08], [mark[0], y0 + h + 0.01, mark[1]], "mark", "lid"),
  ];
}

/** The 28P3 DIP: two rows of legs bent down from the body's sides. */
function dip(pkg: ChipPackage, [l, w, h]: readonly [number, number, number]): PackageModel {
  const n = Math.max(2, pkg.pins ?? 28);
  const pitch = pkg.pitchMm ?? 2.54;
  const perSide = Math.floor(n / 2);
  const y0 = 0.38; // A1, base to seating plane (0.015 in).
  const pieces: Piece[] = moulded(l, w, h, y0, [-l / 2 + 2, 0]);
  for (const side of [-1, 1])
    for (let i = 0; i < perSide; i++) {
      const x = (i - (perSide - 1) / 2) * pitch;
      pieces.push(box([1.27, 0.25, 0.7], [x, y0 + h * 0.35, side * (w / 2 + 0.35)], "lead"));
      pieces.push(box([0.46, 3.3 + y0 + h * 0.35, 0.25], [x, (y0 + h * 0.35 - 3.3) / 2, side * (w / 2 + 0.6)], "lead"));
    }
  return { pieces, length: l, width: w + 1.5, top: y0 + h, dieY: y0 + h * 0.6, toScale: true };
}

/** The LQFP: gull-wing leads on all four sides. */
function lqfp(pkg: ChipPackage, [l, w, h]: readonly [number, number, number]): PackageModel {
  const n = Math.max(4, pkg.pins ?? 64);
  const pitch = pkg.pitchMm ?? 0.5;
  const perSide = Math.floor(n / 4);
  const y0 = 0.1; // A1.
  const pieces: Piece[] = moulded(l, w, h, y0, [-l / 2 + 1, -w / 2 + 1]);
  for (let side = 0; side < 4; side++)
    for (let i = 0; i < perSide; i++) {
      const along = (i - (perSide - 1) / 2) * pitch;
      const out = (side < 2 ? w : l) / 2 + 0.5;
      const sign = side % 2 ? 1 : -1;
      pieces.push(
        side < 2
          ? box([0.22, 0.15, 1], [along, 0.075, sign * out], "lead")
          : box([1, 0.15, 0.22], [sign * out, 0.075, along], "lead"),
      );
    }
  return { pieces, length: l + 2, width: w + 2, top: y0 + h, dieY: y0 + h * 0.6, toScale: true };
}

/** A schematic ball-grid package: substrate, balls, the die, and a lid on top. */
function bga(): PackageModel {
  const s = 14;
  const pieces: Piece[] = [box([s, 0.5, s], [0, 0.55, 0], "substrate"), box([6, 0.3, 6], [0, 0.95, 0], "die")];
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 12; j++) pieces.push(ball(0.6, [(i - 5.5) * 1.1, 0.3, (j - 5.5) * 1.1]));
  pieces.push(box([s - 1, 0.9, s - 1], [0, 1.25, 0], "spreader", "lid"));
  return { pieces, length: s, width: s, top: 1.7, dieY: 1.1, toScale: false };
}

/**
 * A schematic system-in-package, after Raspberry Pi's RP3A0 cross-section: solder balls, the
 * substrate, the bottom die, an interposer, the top die and the mould over them.
 */
function sip(): PackageModel {
  const s = 12;
  const pieces: Piece[] = [box([s, 0.5, s], [0, 0.55, 0], "substrate")];
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 10; j++) pieces.push(ball(0.6, [(i - 4.5) * 1.1, 0.3, (j - 4.5) * 1.1]));
  pieces.push(box([9, 0.3, 9], [0, 0.95, 0], "die"));
  pieces.push(box([9.4, 0.1, 9.4], [0, 1.15, 0], "interposer"));
  pieces.push(box([8.4, 0.3, 8.4], [0, 1.35, 0], "die", "top"));
  pieces.push(box([s, 1.4, s], [0, 1.5, 0], "body", "lid"));
  return { pieces, length: s, width: s, top: 2.2, dieY: 1.1, toScale: false };
}

/** The pieces of a chip's package. */
export function packageModel(pkg: ChipPackage): PackageModel {
  const body = pkg.bodyMm;
  if (pkg.kind === "dip" && body) return dip(pkg, body);
  if (pkg.kind === "lqfp" && body) return lqfp(pkg, body);
  if (pkg.kind === "sip") return sip();
  return bga();
}

/** How many leads or balls a model has (what the tests count). */
export const contacts = (m: PackageModel): number =>
  m.pieces.filter((p) => p.material === "ball" || (p.material === "lead" && p.size[1] <= 0.25)).length;
