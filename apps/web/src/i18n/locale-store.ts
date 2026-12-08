import { env } from "@/config/env";
import { createPersistentStore, useStore } from "@/lib/storage";
import { isLocaleChoice, type LocaleChoice, REMOVED_LOCALES, SOURCE_LOCALE } from "./locales";

// The reader's language choice, per browser. A new reader starts in VITE_DEFAULT_LOCALE (English
// unless configured otherwise); a stale or hand-edited value falls back to it too.
const DEFAULT_CHOICE: LocaleChoice = isLocaleChoice(env.defaultLocale) ? env.defaultLocale : "auto";
const raw = createPersistentStore<unknown>("esp-locale", DEFAULT_CHOICE);

/** The stored choice: a language removed in Etapa 14.5 reads as English; anything else unknown, the default. */
export const choiceOf = (value: unknown): LocaleChoice => {
  if (isLocaleChoice(value)) return value;
  if (typeof value === "string" && REMOVED_LOCALES.has(value)) return SOURCE_LOCALE;
  return DEFAULT_CHOICE;
};

const read = (): LocaleChoice => choiceOf(raw.get());

export const localeChoiceStore = {
  get: read,
  subscribe: raw.subscribe,
  set: (choice: LocaleChoice) => raw.set(choice),
};

export const useLocaleChoice = (): LocaleChoice => useStore(localeChoiceStore);

/** The browser's language preferences, most preferred first. */
export const browserLanguages = (): readonly string[] =>
  typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
