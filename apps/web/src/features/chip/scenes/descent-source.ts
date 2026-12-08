// Which descent the datasheet's home shows for the active board (Etapa 15.1), pure so every board
// is tested without a browser. The descent always starts from the board's own model, the one the
// board page and the labs show (features/home/board3d/models.ts), and aims at the chip's part.
import type { Board } from "@/domain/board";
import type { ChipAbout, ChipPackage } from "@/domain/chip";
import { anchorPoint } from "@/features/home/board3d/models";

/** The ESP32-S3 module's part on the DevKitC pack: the descent dives through its can. */
export const MODULE_PART = "module";

export type DescentSource =
  /** The DevKitC's drawn model: the camera dives into the module, its can lifts, the QFN56 opens. */
  | { readonly kind: "module"; readonly part: string; readonly anchor: readonly [number, number, number] }
  /** Any other board: its model, then the chip's package rises from where the chip sits on it. */
  | {
      readonly kind: "package";
      readonly pkg: ChipPackage;
      readonly part: string;
      readonly anchor: readonly [number, number, number];
    };

const partAnchor = (board: Board, part: string): [number, number, number] | null => {
  const found = board.parts.find((p) => p.id === part)?.anchor;
  return found ? anchorPoint(found) : null;
};

/**
 * The descent for this board and chip, or none. The module dive is the DevKitC's own (its drawing
 * has the can to lift), so another board with an ESP32-S3 (a reader's own) never borrows it: it gets
 * the package descent when the chip pack has a package, and no descent otherwise.
 */
export function descentSource(board: Board, about: ChipAbout): DescentSource | null {
  const devkitc = "procedural" in board.model3d && board.model3d.procedural === "esp32-devkitc";
  if (about.descent && devkitc) {
    return { kind: "module", part: MODULE_PART, anchor: partAnchor(board, MODULE_PART) ?? [0, 0, 0] };
  }
  const pkg = about.package;
  if (!pkg) return null;
  // A board without an anchor for the chip's part rises from its centre (a reader's board, say).
  return { kind: "package", pkg, part: pkg.part, anchor: partAnchor(board, pkg.part) ?? [0, 0, 0] };
}

/** What a descent's stage depends on: a change of any of these builds a new scene. */
export const descentKey = (board: Board, chip: string): string =>
  `${board.id}|${"src" in board.model3d ? board.model3d.src : board.model3d.procedural}|${chip}`;
