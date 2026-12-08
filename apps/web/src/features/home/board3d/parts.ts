import type { Board } from "@/domain/board";
import type { UsageRule } from "@/domain/chip";
import { lessonUses } from "@/domain/chip";
import type { ActiveLesson, LessonEntry } from "@/domain/lesson";
import type home from "@/locales/en/home.json";
import { PART_NAMES, type PartName } from "@/ui/parts/registry";
import { anchorPoint, modelOf } from "./models";

// The parts of the board the explorer points at, and which lessons use each one. Both come from the
// board pack (packs/boards/<id>/board.json, `parts`): each part says which lessons use it with a
// usage rule, so a new lesson shows up under its parts without touching code. Each callout's
// title and text live in the "home" catalogue (board.parts.<id>).

/** A part id the board's 3D model can light up and anchor a callout to ("usb", "stlink"…). */
export type PartId = string;

/** The parts with a callout title and text in the "home" catalogue (parts.test.ts checks every pack's). */
export type PartTextId = keyof (typeof home)["board"]["parts"];

export interface BoardPart {
  readonly id: PartId;
  readonly part: PartName;
  /** Which side of the model the callout sits on, on wide screens. */
  readonly side: "left" | "right";
  readonly uses: UsageRule;
  /** Where its callout points on the model, in model units; none: no callout in 3D. */
  readonly anchor?: readonly [number, number, number];
}

const isPartName = (v: string): v is PartName => (PART_NAMES as readonly string[]).includes(v);

/** A board's parts, checked against what its 3D model and the parts library can draw. */
export function boardParts(board: Board): readonly BoardPart[] {
  const drawn = modelOf(board).parts;
  return board.parts.map((p) => {
    if (drawn && !drawn.includes(p.id))
      throw new Error(`Board ${board.id}: the 3D model has no part "${p.id}"`);
    if (!isPartName(p.icon)) throw new Error(`Board ${board.id}: no part drawing "${p.icon}"`);
    return {
      id: p.id,
      part: p.icon,
      side: p.side,
      uses: p.uses,
      ...(p.anchor ? { anchor: anchorPoint(p.anchor) } : {}),
    };
  });
}

/** The open lessons that use a part, in table-of-contents order. */
export function partLessons(part: BoardPart, lessons: readonly LessonEntry[]): ActiveLesson[] {
  return lessons.filter((l): l is ActiveLesson => l.kind === "lesson" && lessonUses(part.uses, l));
}
