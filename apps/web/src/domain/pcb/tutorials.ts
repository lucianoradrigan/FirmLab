import { texTitle } from "@/domain/tex-title";
import type { Block, CourseIndex, Inline, UnitEntry } from "@firmlab/pack-schema/theory";

// The PCB handbook's guided KiCad tutorials (chapters/tutorials/*.tex) as labs: the reader ticks
// each step of the handbook's numbered procedures, and the "Check your design" box. Which units
// are tutorials comes from their titles, as the handbook writes them.

export const PCB_COURSE = "pcb-v12";
const TUTORIAL = /^(Guided KiCad (mini-tutorial|laboratory)|Integrated laboratory challenge)\b/;

export interface TutorialEntry {
  readonly unit: UnitEntry;
  /** "8.8": the section number in the handbook. */
  readonly n: string | undefined;
  /** The title without the "Guided KiCad mini-tutorial:" lead, and its TeX as text. */
  readonly short: string;
  readonly kind: "tutorial" | "laboratory" | "challenge";
}

/** The handbook's titles go on lower-case after their colon: a title on its own starts upper-case. */
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function tutorialsOf(index: CourseIndex): TutorialEntry[] {
  return index.groups.flatMap((g) =>
    g.units.flatMap((unit) => {
      const m = TUTORIAL.exec(unit.title);
      if (!m) return [];
      const kind = m[2] === "laboratory" ? "laboratory" : m[2] ? "tutorial" : "challenge";
      return [{ unit, n: unit.n, short: texTitle(capitalise(unit.title.replace(/^[^:]*:\s*/, ""))), kind } as const];
    }),
  );
}

/** A unit's top-level blocks, with each numbered procedure that follows a heading marked as steps. */
export type TutorialPart =
  | { readonly kind: "blocks"; readonly blocks: readonly Block[] }
  | { readonly kind: "steps"; readonly id: string; readonly items: readonly (readonly Block[])[]; readonly start: number }
  | { readonly kind: "check"; readonly id: string; readonly block: Block };

export function tutorialParts(blocks: readonly Block[]): TutorialPart[] {
  const parts: TutorialPart[] = [];
  let run: Block[] = [];
  let lists = 0;
  const flush = () => {
    if (run.length) parts.push({ kind: "blocks", blocks: run });
    run = [];
  };
  blocks.forEach((b, i) => {
    const prev = blocks[i - 1];
    if (b.t === "list" && b.ordered && prev?.t === "h") {
      flush();
      parts.push({ kind: "steps", id: `s${lists++}`, items: b.items, start: b.start ?? 1 });
    } else if (b.t === "box" && b.kind === "checkdesign") {
      flush();
      parts.push({ kind: "check", id: "check", block: b });
    } else {
      run.push(b);
    }
  });
  flush();
  return parts;
}

/** Every tickable key of a tutorial: one per step, plus its design check. */
export function tutorialKeys(unitId: string, parts: readonly TutorialPart[]): string[] {
  return parts.flatMap((p) =>
    p.kind === "steps" ? p.items.map((_, i) => `${unitId}:${p.id}-${i}`) : p.kind === "check" ? [`${unitId}:check`] : [],
  );
}

export const stepKey = (unitId: string, listId: string, i: number) => `${unitId}:${listId}-${i}`;

export function tallyTicks(keys: readonly string[], ticks: Readonly<Record<string, boolean>>) {
  return { done: keys.filter((k) => ticks[k]).length, total: keys.length };
}

/** Plain text of inline nodes (for labels and searches). */
export function inlineText(nodes: readonly Inline[]): string {
  return nodes
    .map((n) => {
      if (n.t === "text") return n.v;
      if (n.t === "code" || n.t === "math") return n.v;
      if (n.t === "br") return " ";
      if ("c" in n) return inlineText(n.c);
      return "";
    })
    .join("");
}
