import type { Nivel } from "@firmlab/pack-schema/nivel";
import type { TrackId } from "./lesson";

/** A theme of lessons. `lessonIds` is the table of contents: order and membership. */
export interface Track {
  readonly id: TrackId;
  readonly title: string;
  readonly blurb: string;
  /** CSS custom property holding the track's colour, e.g. "--rfid". */
  readonly color: `--${string}`;
  readonly lessonIds: readonly string[];
  readonly plannedLessonIds?: readonly string[];
  readonly planned?: boolean;
  /** Etapa 24.1: the section that lists it (absent: Universidad). */
  readonly nivel?: Nivel;
}
