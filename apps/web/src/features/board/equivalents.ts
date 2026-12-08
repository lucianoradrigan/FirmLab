import type { TheoryMap } from "@embedded-ia/pack-schema/theory";
import type { Board } from "@/domain/board";
import type { TrackId } from "@/domain/lesson";

// When a lab is written for another board: the labs of the active board that practise the same
// theory (packs/courses/map.json), so "not for your board" still leads somewhere. Pure.

/** The board a track's labs are written for: the first board (in pack order) that lists it. */
export const homeBoardOf = (track: TrackId, boards: Iterable<Board>): Board | undefined =>
  [...boards].find((b) => b.tracks.includes(track));

/**
 * Lessons on `board` that share a unit of theory with `lessonId`, most shared units first, in
 * the map's reading order otherwise.
 */
export function equivalentLessons(
  lessonId: string,
  board: Board,
  map: TheoryMap,
  trackOf: (lessonId: string) => TrackId | undefined,
): readonly string[] {
  const shared = new Map<string, number>();
  for (const link of map.links) {
    const lessons = link.lessons ?? [];
    if (!lessons.includes(lessonId)) continue;
    for (const other of lessons) {
      const track = trackOf(other);
      if (other === lessonId || !track || !board.tracks.includes(track)) continue;
      shared.set(other, (shared.get(other) ?? 0) + 1);
    }
  }
  return [...shared.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
