import { type KeyboardEvent, useRef } from "react";
import { localeChoiceStore } from "@/i18n/locale-store";
import { LOCALE_INFO } from "@/i18n/locales";
import { useLocale } from "@/i18n/use-locale";
import { Icon } from "@/ui/Icon";
import { languageOptions } from "./language-options";
import styles from "./LanguageChoices.module.css";

/**
 * Settings' language picker: the two languages as cards, the way the page shows its other
 * choices. A radio group: one tab stop, arrow keys move and pick.
 */
export function LanguageChoices({ labelledBy }: { labelledBy: string }) {
  const locale = useLocale();
  const group = useRef<HTMLDivElement>(null);
  const options = languageOptions(locale);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    // Left and right follow the reading direction.
    const sideways = e.key === "ArrowLeft" || e.key === "ArrowRight";
    const sign = sideways && LOCALE_INFO[locale].dir === "rtl" ? -1 : 1;
    const at = options.findIndex((o) => o.locale === locale);
    const next = options.at((at + step * sign) % options.length);
    if (!next) return;
    localeChoiceStore.set(next.locale);
    group.current?.querySelector<HTMLElement>(`[data-choice='${next.locale}']`)?.focus();
  };

  return (
    <div
      ref={group}
      className={styles.grid}
      role="radiogroup"
      aria-labelledby={labelledBy}
    >
      {options.map((o) => {
        // The language on screen is checked, whether the reader picked it or the browser did.
        const checked = locale === o.locale;
        return (
          <button
            key={o.locale}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            data-choice={o.locale}
            className={styles.card}
            onClick={() => localeChoiceStore.set(o.locale)}
            onKeyDown={onKey}
          >
            <span className={styles.top}>
              <span className={styles.native} lang={LOCALE_INFO[o.locale].tag}>
                {o.native}
              </span>
              {checked ? (
                <span className={styles.tick} aria-hidden="true">
                  <Icon name="check" size={15} stroke={2.6} />
                </span>
              ) : null}
            </span>
            <span className={styles.translated}>{o.translated}</span>
          </button>
        );
      })}
    </div>
  );
}
