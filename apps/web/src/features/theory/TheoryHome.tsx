import { useSuspenseQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { COURSE_IDS, courseIndexQuery, minutesOf } from "./data";
import styles from "./theory.module.css";

/** #/theory: the course handbooks. */
export function TheoryHome() {
  const { t } = useTranslation("theory");
  const indexes = useSuspenseQueries({ queries: COURSE_IDS.map(courseIndexQuery) }).map((q) => q.data);
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>{t("kicker")}</p>
        <h2>{t("title")}</h2>
        <p>{t("intro")}</p>
      </header>
      <ul className={styles.courses}>
        {indexes.map((index) => {
          const units = index.groups.flatMap((g) => g.units);
          const words = units.reduce((n, u) => n + u.words, 0);
          return (
            <li key={index.id} className={styles.course}>
              <p className={styles.kicker}>{t("edition", { edition: index.edition })}</p>
              <h3>
                <Link to={`/theory/${index.id}`}>{index.title}</Link>
              </h3>
              <p>{index.subtitle}</p>
              <p className={styles.meta}>
                {t("units", { count: units.length })} · {t("hours", { count: Math.round(minutesOf(words) / 60) })} ·{" "}
                {t("figures", { count: index.stats.figures + index.stats.tikz })} · <span lang="en">{t("language")}</span>
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
