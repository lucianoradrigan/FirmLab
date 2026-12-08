// The languages the guide speaks. Pure data and rules, no i18next: the rest of i18n builds on it.
// Adding a language = an entry here + a folder in src/locales/<code>/ (see docs/I18N.md).

// Etapa 14.5: English and Spanish only. The other ten languages were removed; a reader who had
// picked one comes back in English (locale-store.ts).
export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];

export const SOURCE_LOCALE: Locale = "en";

export type Direction = "ltr" | "rtl";

export interface LocaleInfo {
  /** The language's name in itself, as the language picker shows it. */
  readonly nativeName: string;
  /** The name in English, for logs. */
  readonly englishName: string;
  /** A few characters for tight spots (the top bar's language button), in the language itself. */
  readonly short: string;
  /** BCP 47 tag for <html lang>, Intl and :lang() (script subtag where it matters). */
  readonly tag: string;
  readonly dir: Direction;
}

export const LOCALE_INFO: Readonly<Record<Locale, LocaleInfo>> = {
  en: { nativeName: "English", englishName: "English", short: "EN", tag: "en", dir: "ltr" },
  es: { nativeName: "Español", englishName: "Spanish", short: "ES", tag: "es", dir: "ltr" },
};

export const isLocale = (value: unknown): value is Locale =>
  typeof value === "string" && (LOCALES as readonly string[]).includes(value);

/** What the reader picked: a language, or "auto" to follow the browser. */
export type LocaleChoice = Locale | "auto";

export const isLocaleChoice = (value: unknown): value is LocaleChoice =>
  value === "auto" || isLocale(value);

/** Languages this guide once offered (until Etapa 14.5): a stored choice of one means English. */
export const REMOVED_LOCALES: ReadonlySet<string> = new Set(["fr", "it", "de", "pl", "tr", "zh", "zh-TW", "ja", "ar", "fa"]);

/** The first supported language among the browser's preferences ("es-MX" → es), else English. */
export function matchLocale(preferred: readonly string[]): Locale {
  for (const tag of preferred) {
    const [base] = tag.toLowerCase().split(/[-_]/);
    if (isLocale(base)) return base;
  }
  return SOURCE_LOCALE;
}

/** The language to show for a choice. */
export const resolveLocale = (choice: LocaleChoice, preferred: readonly string[]): Locale =>
  choice === "auto" ? matchLocale(preferred) : choice;
