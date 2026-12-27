import type { CourseTitles } from "@firmlab/pack-schema/theory";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { texTitle } from "@/domain/tex-title";
import { courseTitlesQuery, hasSpanish } from "./data";

// The language a handbook is read in. The handbooks are in English; one with a Spanish translation
// (packs/courses/<course>/translations/es) is shown in Spanish when the guide is in Spanish, and the
// reader may ask for the English original. That choice is kept in this browser.

const KEY = "firmlab.theory.original";
const listeners = new Set<() => void>();
let original: boolean | null = null;

function load(): boolean {
  if (original !== null) return original;
  try {
    original = localStorage.getItem(KEY) === "1";
  } catch {
    original = false;
  }
  return original;
}

export const theoryOriginal = {
  get: load,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  set(value: boolean) {
    original = value;
    try {
      localStorage.setItem(KEY, value ? "1" : "0");
    } catch {
      // Storage blocked: the choice lasts for this visit.
    }
    for (const l of listeners) l();
  },
};

/** Whether the guide is in Spanish and the course has a Spanish text to offer. */
export function useSpanishOffered(course: string): boolean {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage === "es" && hasSpanish(course);
}

/** Whether the reader asked for the English original. */
export const useOriginal = (): boolean => useSyncExternalStore(theoryOriginal.subscribe, theoryOriginal.get, theoryOriginal.get);

interface Entry {
  readonly id: string;
  readonly title: string;
}

export interface Titles {
  /** The language of these titles, for `lang`. */
  readonly lang: string;
  readonly subtitle: (course: { readonly subtitle: string }) => string;
  readonly group: (group: Entry) => string;
  readonly unit: (unit: Entry) => string;
}

export function titlesFrom(translated: CourseTitles | null, language: string): Titles {
  return {
    lang: translated?.language ?? language,
    subtitle: (c) => translated?.subtitle ?? c.subtitle,
    group: (g) => texTitle(translated?.groups[g.id] ?? g.title),
    unit: (u) => texTitle(translated?.units[u.id] ?? u.title),
  };
}

/** A course's titles in the language of the guide, or as the handbook has them. */
export function useTitles(course: string, language: string): Titles {
  const spanish = useSpanishOffered(course);
  const { data } = useSuspenseQuery(courseTitlesQuery(course, spanish));
  return titlesFrom(data, language);
}
