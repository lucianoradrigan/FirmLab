import { useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { progressOf, type ProgressState } from "@/domain/pcb/tutorial-library";
import { PCB_COURSE, tallyTicks, tutorialsOf } from "@/domain/pcb/tutorials";
import { courseIndexQuery } from "@/features/theory/data";
import { type TutorialCard, tutorialCard, tutorialUnitQueries } from "./tutorial-data";
import { usePcbTicks } from "./ticks-store";

/** A tutorial as the PCB pages list it: its card, and the reader's ticks on it. */
export interface TutorialItem extends TutorialCard {
  readonly id: string;
  readonly title: string;
  readonly done: number;
  readonly total: number;
  readonly progress: ProgressState;
}

/**
 * Every guided tutorial of the PCB handbook with the reader's progress, in the handbook's order
 * (Etapa 15.2: the PCB home and the library read the same list). Suspends until the units load.
 */
export function useTutorialItems(): readonly TutorialItem[] {
  const { data: index } = useSuspenseQuery(courseIndexQuery(PCB_COURSE));
  const units = useSuspenseQueries({ queries: tutorialUnitQueries(index) });
  const ticks = usePcbTicks();
  return tutorialsOf(index).flatMap((entry, i) => {
    const unit = units[i]?.data;
    if (!unit) return [];
    const card = tutorialCard(entry, unit);
    const { done, total } = tallyTicks(card.keys, ticks);
    return [{ ...card, id: card.unit.id, title: card.short, done, total, progress: progressOf(done, total) }];
  });
}
