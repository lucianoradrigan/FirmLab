import { BLOCK_FAMILIES, type BlockFamily, type ChipPackage, type HeadlineNumber } from "@/domain/chip";

// Etapa 15.6: what each layer of the descent shows about the chip on the active board, beside its
// card, so the explosion says how the devices differ, not only what a layer is. From the chip
// pack's own, cited data. Pure.

export type LayerSpec =
  /** One of the chip's headline numbers (cores, clock, memory…), as the pack gives it. */
  | { readonly kind: "number"; readonly id: string; readonly label: string; readonly value: number; readonly unit: string }
  /** A fact of the package drawing: its kind, pins, body (mm, to 0.1) and pin pitch (mm, to 0.01). */
  | { readonly kind: "package"; readonly field: "kind"; readonly value: ChipPackage["kind"] }
  | { readonly kind: "package"; readonly field: "pins" | "pitch"; readonly value: number }
  | { readonly kind: "package"; readonly field: "body"; readonly value: readonly number[] }
  /** The package has no public drawing with sizes. */
  | { readonly kind: "noDrawing" }
  /** How many of the die's blocks are in a family. */
  | { readonly kind: "family"; readonly family: BlockFamily; readonly count: number };

export interface SpecChip {
  readonly headline: readonly HeadlineNumber[];
  readonly package?: ChipPackage;
  readonly blocks: readonly { readonly family: BlockFamily }[];
}

/** A size in mm, to `digits` decimals (34.67 → 34.7; 2.54 stays 2.54 to 2). */
const mm = (x: number, digits = 1) => Number(x.toFixed(digits));

/** The package's facts, in the order a reader compares them: kind, pins, size, pitch. */
export function packageSpecs(pkg: ChipPackage): LayerSpec[] {
  const out: LayerSpec[] = [{ kind: "package", field: "kind", value: pkg.kind }];
  if (pkg.pins !== undefined) out.push({ kind: "package", field: "pins", value: pkg.pins });
  if (pkg.bodyMm) out.push({ kind: "package", field: "body", value: pkg.bodyMm.map((x) => mm(x)) });
  if (pkg.pitchMm !== undefined) out.push({ kind: "package", field: "pitch", value: mm(pkg.pitchMm, 2) });
  if (!pkg.bodyMm) out.push({ kind: "noDrawing" });
  return out;
}

/** The die's blocks by family, the families it has, in the atlas order. */
export function familySpecs(blocks: SpecChip["blocks"]): LayerSpec[] {
  return BLOCK_FAMILIES.flatMap((family) => {
    const count = blocks.filter((b) => b.family === family).length;
    return count ? [{ kind: "family", family, count } as const] : [];
  });
}

/**
 * What a layer shows: the board, the chip's headline numbers; the package, its drawing's facts;
 * the die, its blocks by family. The module and the can (the ESP32-S3's dive) and the opened
 * package show only their card.
 */
export function layerSpecs(layer: string, chip: SpecChip): LayerSpec[] {
  switch (layer) {
    case "board":
      return chip.headline.map((n) => ({ kind: "number", id: n.id, label: n.label, value: n.value, unit: n.unit }));
    case "package":
      return chip.package ? packageSpecs(chip.package) : [];
    case "die":
      return familySpecs(chip.blocks);
    default:
      return [];
  }
}
