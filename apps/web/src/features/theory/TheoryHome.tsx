import { useSuspenseQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { COURSE_IDS, courseIndexQuery, courseTitlesQuery, hasSpanish, minutesOf } from "./data";
import { titlesFrom } from "./theory-language";
import styles from "./theory.module.css";

/** #/theory: the course handbooks. */
export function TheoryHome() {
  const { t, i18n } = useTranslation("theory");
  const inSpanish = (course: string) => i18n.resolvedLanguage === "es" && hasSpanish(course);
  const indexes = useSuspenseQueries({ queries: COURSE_IDS.map(courseIndexQuery) }).map((q) => q.data);
  const translated = useSuspenseQueries({ queries: COURSE_IDS.map((c) => courseTitlesQuery(c, inSpanish(c))) }).map((q) => q.data);
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>{t("kicker")}</p>
        <h2>{t("title")}</h2>
        <p>{t("intro")}</p>
      </header>
      <ul className={styles.courses}>
        {indexes.map((index, i) => {
          const titles = titlesFrom(translated[i] ?? null, index.language);
          const units = index.groups.flatMap((g) => g.units);
          const words = units.reduce((n, u) => n + u.words, 0);
          return (
            <li key={index.id} className={styles.course}>
              <p className={styles.kicker}>{t("edition", { edition: index.edition })}</p>
              <h3>
                <Link to={`/theory/${index.id}`} lang={index.language}>
                  {index.title}
                </Link>
              </h3>
              <p lang={titles.lang}>{titles.subtitle(index)}</p>
              <p className={styles.meta}>
                {t("units", { count: units.length })} · {t("hours", { count: Math.round(minutesOf(words) / 60) })} ·{" "}
                {t("figures", { count: index.stats.figures + index.stats.tikz })} · <span>{t(inSpanish(index.id) ? "translated" : "language")}</span>
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
