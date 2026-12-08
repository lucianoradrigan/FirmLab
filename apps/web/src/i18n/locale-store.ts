import { env } from "@/config/env";
import { createPersistentStore, useStore } from "@/lib/storage";
import { isLocaleChoice, type LocaleChoice } from "./locales";

// The reader's language choice, per browser. A new reader starts in VITE_DEFAULT_LOCALE (English
// unless configured otherwise); a stale or hand-edited value falls back to it too.
const DEFAULT_CHOICE: LocaleChoice = isLocaleChoice(env.defaultLocale) ? env.defaultLocale : "auto";
const raw = createPersistentStore<unknown>("esp-locale", DEFAULT_CHOICE);

const read = (): LocaleChoice => {
  const value = raw.get();
  return isLocaleChoice(value) ? value : DEFAULT_CHOICE;
};

export const localeChoiceStore = {
  get: read,
  subscribe: raw.subscribe,
  set: (choice: LocaleChoice) => raw.set(choice),
};

export const useLocaleChoice = (): LocaleChoice => useStore(localeChoiceStore);

/** The browser's language preferences, most preferred first. */
export const browserLanguages = (): readonly string[] =>
  typeof navigator === "undefined" ? [] : (navigator.languages ?? [navigator.language]);
