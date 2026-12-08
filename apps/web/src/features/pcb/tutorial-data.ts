import type { CourseIndex, Unit } from "@embedded-ia/pack-schema/theory";
import { TUTORIAL_META, type TutorialGroup } from "@/content/pcb-tutorials";
import { estimateMinutes, type TutorialLevel, tutorialLevel } from "@/domain/pcb/tutorial-library";
import { PCB_COURSE, type TutorialEntry, tutorialKeys, tutorialParts, tutorialsOf } from "@/domain/pcb/tutorials";
import { unitQuery } from "@/features/theory/data";

/** A tutorial as the library lists it: the handbook's entry with its level, steps, time and place. */
export interface TutorialCard extends TutorialEntry {
  readonly group: TutorialGroup;
  readonly level: TutorialLevel | undefined;
  readonly keys: readonly string[];
  readonly minutes: number;
  readonly after: readonly string[];
  readonly kicad: readonly string[];
  readonly video: string | undefined;
}

export function tutorialCard(entry: TutorialEntry, unit: Unit): TutorialCard {
  const meta = TUTORIAL_META[entry.unit.id];
  const parts = tutorialParts(unit.blocks);
  const keys = tutorialKeys(entry.unit.id, parts);
  const level = tutorialLevel(unit.blocks);
  return {
    ...entry,
    group: meta?.group ?? "projects",
    level,
    keys,
    minutes: estimateMinutes(keys.length, level),
    after: meta?.after ?? [],
    kicad: meta?.kicad ?? [],
    video: meta?.video,
  };
}

/** Every unit a library needs, fetched together (the units are static files of the build). */
export const tutorialUnitQueries = (index: CourseIndex) => tutorialsOf(index).map((t) => unitQuery(PCB_COURSE, t.unit.id));
