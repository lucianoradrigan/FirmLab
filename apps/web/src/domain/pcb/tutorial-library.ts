import type { Block, Inline } from "@firmlab/pack-schema/theory";
import { type TutorialPart, inlineText } from "./tutorials";

// The tutorial library and stepper, as plain logic: a tutorial's level and time, the library's
// filters, and the screens a tutorial is read in (one step per screen).

export type TutorialLevel = "basic" | "intermediate" | "advanced";
const LEVELS: Readonly<Record<string, TutorialLevel>> = {
  BASIC: "basic",
  BEGINNER: "basic",
  INTERMEDIATE: "intermediate",
  ADVANCED: "advanced",
};

/** The handbook opens each tutorial with its level in capitals ("INTERMEDIATE"). */
export function tutorialLevel(blocks: readonly Block[]): TutorialLevel | undefined {
  const first = blocks[0];
  if (first?.t !== "p") return undefined;
  return LEVELS[inlineText(first.c).trim().toUpperCase()];
}

/** The blocks without the level line (shown as a badge instead). */
export const withoutLevel = (blocks: readonly Block[]): readonly Block[] =>
  tutorialLevel(blocks) ? blocks.slice(1) : blocks;

/** A working estimate: 4 minutes a KiCad step, 10 to read, rounded up to 5 minutes. */
export function estimateMinutes(steps: number, level: TutorialLevel | undefined): number {
  const factor = level === "advanced" ? 1.5 : 1;
  return Math.ceil(((steps * 4 + 10) * factor) / 5) * 5;
}

export type ProgressState = "new" | "started" | "done";
export const progressOf = (done: number, total: number): ProgressState =>
  total > 0 && done >= total ? "done" : done > 0 ? "started" : "new";

export interface LibraryFilter {
  readonly query: string;
  readonly group: string | "all";
  readonly level: TutorialLevel | "all";
  readonly progress: ProgressState | "all";
}

export interface LibraryItem {
  readonly id: string;
  readonly title: string;
  readonly n: string | undefined;
  readonly group: string;
  readonly level: TutorialLevel | undefined;
  readonly progress: ProgressState;
}

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

/** Every word of the query must appear in the title or the section number. */
export function filterLibrary<T extends LibraryItem>(items: readonly T[], f: LibraryFilter): T[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  return items.filter(
    (it) =>
      (f.group === "all" || it.group === f.group) &&
      (f.level === "all" || it.level === f.level) &&
      (f.progress === "all" || it.progress === f.progress) &&
      words.every((w) => fold(`${it.n ?? ""} ${it.title}`).includes(w)),
  );
}

/** One screen of the stepper. Steps carry the key their tick is stored under. */
export type Screen =
  | { readonly kind: "overview"; readonly blocks: readonly Block[] }
  | {
      readonly kind: "step";
      readonly key: string;
      /** The procedure it belongs to (its numbered list). */
      readonly list: string;
      /** The step's number in its procedure, and how many the procedure has. */
      readonly number: number;
      readonly of: number;
      /** What is shown at once: the step's first block. The rest goes under "More detail". */
      readonly lead: readonly Block[];
      readonly more: readonly Block[];
      /** The whole step, unsplit. */
      readonly item: readonly Block[];
    }
  | { readonly kind: "reading"; readonly blocks: readonly Block[] }
  | { readonly kind: "check"; readonly key: string; readonly block: Block };

/** A step's text past this length folds its later sentences under "More detail". */
const LONG = 320;

/**
 * A long one-paragraph step splits after its first sentence (at a ". " in plain text, past the
 * first 60 characters); the rest goes under "More detail". Further blocks always go there.
 */
export function splitStep(item: readonly Block[]): { lead: readonly Block[]; more: readonly Block[] } {
  if (item.length > 1) return { lead: item.slice(0, 1), more: item.slice(1) };
  const p = item[0];
  if (p?.t !== "p" || inlineText(p.c).length <= LONG) return { lead: item, more: [] };
  let seen = 0;
  for (let i = 0; i < p.c.length; i++) {
    const node: Inline | undefined = p.c[i];
    if (node?.t !== "text") {
      seen += node ? inlineText([node]).length : 0;
      continue;
    }
    const at = node.v.indexOf(". ", Math.max(0, 60 - seen));
    if (at >= 0) {
      const head: Inline[] = [...p.c.slice(0, i), { t: "text", v: node.v.slice(0, at + 1) }];
      const tail: Inline[] = [{ t: "text", v: node.v.slice(at + 2) }, ...p.c.slice(i + 1)];
      return { lead: [{ ...p, c: head }], more: [{ ...p, c: tail }] };
    }
    seen += node.v.length;
  }
  return { lead: item, more: [] };
}

/**
 * The stepper's screens: the opening text first (objective, prerequisites), then each numbered
 * step on its own screen, the explanation that follows as a reading screen, and the design check
 * last. Tick keys match the long page's, so progress carries over.
 */
export function stepperScreens(unitId: string, parts: readonly TutorialPart[]): Screen[] {
  const screens: Screen[] = [];
  parts.forEach((part, i) => {
    if (part.kind === "blocks") {
      // The heading that introduces the next procedure ("2. Step-by-step in KiCad") belongs to it.
      const next = parts[i + 1];
      const blocks = next?.kind === "steps" && part.blocks.at(-1)?.t === "h" ? part.blocks.slice(0, -1) : part.blocks;
      if (!blocks.length) return;
      if (screens.length === 0) screens.push({ kind: "overview", blocks: withoutLevel(blocks) });
      else screens.push({ kind: "reading", blocks });
    } else if (part.kind === "steps") {
      part.items.forEach((item, k) =>
        screens.push({
          kind: "step",
          key: `${unitId}:${part.id}-${k}`,
          list: part.id,
          number: part.start + k,
          of: part.start + part.items.length - 1,
          ...splitStep(item),
          item,
        }),
      );
    } else {
      screens.push({ kind: "check", key: `${unitId}:check`, block: part.block });
    }
  });
  if (screens[0]?.kind !== "overview") screens.unshift({ kind: "overview", blocks: [] });
  return screens;
}

/** The heading text a procedure's screens carry ("Step-by-step in KiCad"), from the blocks before it. */
export function procedureTitle(parts: readonly TutorialPart[], listId: string): string | undefined {
  const at = parts.findIndex((p) => p.kind === "steps" && p.id === listId);
  const before = parts[at - 1];
  const h = before?.kind === "blocks" ? before.blocks.at(-1) : undefined;
  return h?.t === "h" ? inlineText(h.c).replace(/^\d+\.\s*/, "") : undefined;
}

/** A screen index from ?step= (1-based in the URL), clamped to the tutorial. */
export function screenIndex(param: string | null, count: number): number {
  const n = Number(param);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, count) - 1 : 0;
}
