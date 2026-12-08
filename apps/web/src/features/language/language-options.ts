import { LOCALE_INFO, type Locale, LOCALES } from "@/i18n/locales";

// What the language pickers (top bar menu, Settings cards) list. Each language is named in
// itself, so a reader finds theirs whatever the page is in, and again in the language on screen,
// so everyone else can read the list too.

export interface LanguageOption {
  readonly locale: Locale;
  /** "Español", in its own script. */
  readonly native: string;
  /** "Spanish", in the language on screen; empty when it would repeat `native`. */
  readonly translated: string;
}

/**
 * The two languages (Etapa 14.5), with names for a page shown in `shown`. A first visit opens in
 * VITE_DEFAULT_LOCALE (English unless configured; with "auto", a Spanish browser gets Spanish and
 * any other English). "Follow my browser" is not listed: with two languages, picking one is the
 * whole choice.
 */
export function languageOptions(shown: Locale): LanguageOption[] {
  const names = new Intl.DisplayNames([LOCALE_INFO[shown].tag], { type: "language" });
  return LOCALES.map((locale) => {
    const native = LOCALE_INFO[locale].nativeName;
    const translated = names.of(LOCALE_INFO[locale].tag) ?? "";
    return { locale, native, translated: same(translated, native) ? "" : translated };
  });
}

const same = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" }) === 0;
