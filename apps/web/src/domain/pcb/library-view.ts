import type { LibraryFilter, ProgressState, TutorialLevel } from "./tutorial-library";

// The tutorial library's view, as plain logic (Etapa 15.2): its filter lives in the URL
// (#/pcb/tutorials?group=power&level=basic&progress=started&q=gerber), so the PCB home's route links
// to a filtered library and the browser's Back returns to it; and the reader's progress per topic.

const LEVELS: readonly TutorialLevel[] = ["basic", "intermediate", "advanced"];
const PROGRESS: readonly ProgressState[] = ["new", "started", "done"];

export const NO_FILTER: LibraryFilter = { query: "", group: "all", level: "all", progress: "all" };

const pick = <T extends string>(allowed: readonly T[], value: string | null): T | "all" =>
  allowed.find((a) => a === value) ?? "all";

/** The filter a URL asks for; anything unknown (an old or mistyped link) means "all". */
export function filterFromParams(params: URLSearchParams, groups: readonly string[]): LibraryFilter {
  return {
    query: params.get("q") ?? "",
    group: pick(groups, params.get("group")),
    level: pick(LEVELS, params.get("level")),
    progress: pick(PROGRESS, params.get("progress")),
  };
}

/** The URL's query for a filter: only what differs from "all", in a fixed order. */
export function paramsOf(filter: LibraryFilter): URLSearchParams {
  const p = new URLSearchParams();
  if (filter.group !== "all") p.set("group", filter.group);
  if (filter.level !== "all") p.set("level", filter.level);
  if (filter.progress !== "all") p.set("progress", filter.progress);
  if (filter.query.trim()) p.set("q", filter.query);
  return p;
}

/** The library filtered to one topic: what each station of the PCB home's route opens. */
export const topicHref = (group: string): string => `/pcb/tutorials?${paramsOf({ ...NO_FILTER, group }).toString()}`;

export interface TopicItem {
  readonly id: string;
  readonly group: string;
  /** Steps ticked and steps in all. */
  readonly done: number;
  readonly total: number;
}

export interface TopicProgress<G extends string = string> {
  readonly group: G;
  /** Tutorials in the topic, and how many are finished or begun. */
  readonly tutorials: number;
  readonly finished: number;
  readonly started: number;
  /** Ticked steps over all the topic's steps, 0–1: what its ring shows. */
  readonly share: number;
}

/** Each topic's tutorials and the reader's progress through them, in the topics' own order. */
export function topicProgress<G extends string>(items: readonly TopicItem[], groups: readonly G[]): TopicProgress<G>[] {
  return groups.map((group) => {
    const mine = items.filter((i) => i.group === group);
    const done = mine.reduce((s, i) => s + Math.min(i.done, i.total), 0);
    const total = mine.reduce((s, i) => s + i.total, 0);
    return {
      group,
      tutorials: mine.length,
      finished: mine.filter((i) => i.total > 0 && i.done >= i.total).length,
      started: mine.filter((i) => i.done > 0 && i.done < i.total).length,
      share: total ? done / total : 0,
    };
  });
}

/**
 * The tutorial to pick up: the one last ticked when it is still unfinished, else the first one begun
 * and unfinished (progress saved before the last one was remembered), else none.
 */
export function resumeTutorial<T extends TopicItem>(items: readonly T[], last: string | null): T | null {
  const open = (i: T) => i.done > 0 && i.done < i.total;
  const remembered = items.find((i) => i.id === last);
  if (remembered && open(remembered)) return remembered;
  return items.find(open) ?? null;
}
