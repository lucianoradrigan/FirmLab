import type { KitIssue, KitPin } from "@embedded-ia/pack-schema/kit";
import type { KitBoard, KitDraft } from "./draft";

/** What every step of the wizard receives. */
export interface StepProps {
  readonly draft: KitDraft;
  readonly setBoard: (change: (board: KitBoard) => KitBoard) => void;
  readonly setDraft: (change: (draft: KitDraft) => KitDraft) => void;
  readonly issues: readonly KitIssue[];
  readonly pins: readonly KitPin[];
  /** A browser URL for each file of the draft (pictures and models being previewed). */
  readonly urls: Readonly<Record<string, string>>;
  /** Adds a file at a path in the kit; `place` writes that path into board.json. */
  readonly addFile: (path: string, file: Blob, place: (board: KitBoard) => KitBoard) => void;
}
