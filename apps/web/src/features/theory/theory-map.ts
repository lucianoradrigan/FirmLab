import type { TheoryMap } from "@embedded-ia/pack-schema/theory";

// packs/courses/map.json: which labs, boards and kit parts put each unit of theory into practice.
// Small and read on lesson and board pages, so it is bundled; theory-map.test.ts checks every id.

const MAPS = import.meta.glob<TheoryMap>("../../../../../packs/courses/map.json", { eager: true, import: "default" });

export const THEORY_MAP: TheoryMap = Object.values(MAPS)[0] ?? { links: [] };

export type TheoryLink = TheoryMap["links"][number];

export const practiceOf = (course: string, unit: string): TheoryLink | undefined =>
  THEORY_MAP.links.find((l) => l.course === course && l.unit === unit);

/** The units a lab puts into practice, in the map's (reading) order. */
export const theoryOfLesson = (lessonId: string): readonly TheoryLink[] =>
  THEORY_MAP.links.filter((l) => l.lessons?.includes(lessonId));

/** The units about a board, or practised on it. */
export const theoryOfBoard = (boardId: string): readonly TheoryLink[] =>
  THEORY_MAP.links.filter((l) => l.boards?.includes(boardId));
