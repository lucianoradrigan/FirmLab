import type { CourseIndex, CourseTitles, TranslatedUnit, Unit, UnitEntry } from "@firmlab/pack-schema/theory";
import { queryOptions } from "@tanstack/react-query";

// The course handbooks' theory, converted from LaTeX by packages/content-tools and committed in
// packs/courses/<course>/theory/. Every unit is its own lazily loaded chunk, so a page loads one
// section, not the book. The documents were validated when they were written (content-tools) and
// are checked again by the tests; the figures are served by tools/theory/vite-plugin.ts.

const PREFIX = "../../../../../packs/courses/";
const INDEXES = import.meta.glob<CourseIndex>("../../../../../packs/courses/*/theory/index.json", {
  import: "default",
});
const UNITS = import.meta.glob<Unit>("../../../../../packs/courses/*/theory/units/*.json", { import: "default" });

// The Spanish of a translated handbook (theory/es/), only loaded when the guide is in Spanish.
const TITLES_ES = import.meta.glob<CourseTitles>("../../../../../packs/courses/*/theory/es/titles.json", { import: "default" });
const UNITS_ES = import.meta.glob<TranslatedUnit>("../../../../../packs/courses/*/theory/es/units/*.json", { import: "default" });

const titlesEsKey = (course: string) => `${PREFIX}${course}/theory/es/titles.json`;
const indexKey = (course: string) => `${PREFIX}${course}/theory/index.json`;
const unitKey = (course: string, unit: string) => `${PREFIX}${course}/theory/units/${unit}.json`;

/** The courses with converted theory, firmware first. */
export const COURSE_IDS: readonly string[] = Object.keys(INDEXES)
  .map((path) => /\/courses\/([^/]+)\/theory\//.exec(path)?.[1] ?? "")
  .filter(Boolean)
  .sort();

export const hasCourse = (course: string): boolean => indexKey(course) in INDEXES;
export const hasUnit = (course: string, unit: string): boolean => unitKey(course, unit) in UNITS;

export const courseIndexQuery = (course: string) =>
  queryOptions({
    queryKey: ["theory", course, "index"] as const,
    queryFn: () => {
      const load = INDEXES[indexKey(course)];
      if (!load) throw new Error(`No theory for course "${course}"`);
      return load();
    },
    staleTime: "static",
  });

export const unitQuery = (course: string, unit: string) =>
  queryOptions({
    queryKey: ["theory", course, "unit", unit] as const,
    queryFn: () => {
      const load = UNITS[unitKey(course, unit)];
      if (!load) throw new Error(`No unit "${unit}" in course "${course}"`);
      return load();
    },
    staleTime: "static",
    gcTime: 10 * 60_000,
  });

export const hasSpanish = (course: string): boolean => titlesEsKey(course) in TITLES_ES;

/** The course's titles in Spanish, or null to use the handbook's own. */
export const courseTitlesQuery = (course: string, spanish: boolean) =>
  queryOptions({
    queryKey: ["theory", course, "titles", spanish] as const,
    queryFn: async () => (spanish ? ((await TITLES_ES[titlesEsKey(course)]?.()) ?? null) : null),
    staleTime: "static",
  });

/** A unit in Spanish, or null if the course has no translation or it was not asked for. */
export const spanishUnitQuery = (course: string, unit: string, spanish: boolean) =>
  queryOptions({
    queryKey: ["theory", course, "unit", unit, "es", spanish] as const,
    queryFn: async () => (spanish ? ((await UNITS_ES[`${PREFIX}${course}/theory/es/units/${unit}.json`]?.()) ?? null) : null),
    staleTime: "static",
    gcTime: 10 * 60_000,
  });

/** A figure or file of a course, from its source folder or its generated figures. */
export const mediaUrl = (course: string, path: string): string =>
  new URL(`theory-media/${course}/${path}`, document.baseURI).href;

/** Where a unit lives: /theory/<course>/<unit>, scrolled to `at` (a heading, figure or equation). */
export const unitHref = (course: string, unit: string, at?: string): string =>
  `/theory/${course}/${unit}${at ? `?at=${encodeURIComponent(at)}` : ""}`;

/** The same place, in the reader's Web view: links inside the converted text stay in it. */
export const webUnitHref = (course: string, unit: string, at?: string): string =>
  `/theory/${course}/${unit}?view=web${at ? `&at=${encodeURIComponent(at)}` : ""}`;

/** Reading time at 200 words a minute, at least one. */
export const minutesOf = (words: number): number => Math.max(1, Math.round(words / 200));

export interface Located {
  readonly group: CourseIndex["groups"][number];
  readonly unit: UnitEntry;
  readonly previous?: UnitEntry;
  readonly next?: UnitEntry;
}

/** A unit's group and its neighbours in reading order (across groups). */
export function locate(index: CourseIndex, unitId: string): Located | null {
  const flat = index.groups.flatMap((group) => group.units.map((unit) => ({ group, unit })));
  const at = flat.findIndex((e) => e.unit.id === unitId);
  const here = flat[at];
  if (!here) return null;
  return { ...here, previous: flat[at - 1]?.unit, next: flat[at + 1]?.unit };
}
