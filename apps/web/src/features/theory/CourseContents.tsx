import { useSuspenseQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { courseIndexQuery, minutesOf, webUnitHref } from "./data";
import { practiceOf } from "./theory-map";
import styles from "./theory.module.css";
import { texTitle } from "@/domain/tex-title";

/** #/theory/:course: the handbook's contents, part by part (chapter by chapter). */
export function CourseContents({ course }: { course: string }) {
  const { t } = useTranslation("theory");
  const { data: index } = useSuspenseQuery(courseIndexQuery(course));
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className={styles.kicker}>
          <Link to="/theory">{t("title")}</Link> · {t("edition", { edition: index.edition })}
        </p>
        <h2 lang={index.language}>{index.title}</h2>
        <p lang={index.language}>{index.subtitle}</p>
        <p className={styles.meta}>
          {t("stats", {
            units: index.groups.reduce((n, g) => n + g.units.length, 0),
            figures: index.stats.figures + index.stats.tikz,
            equations: index.stats.equations,
            tables: index.stats.tables,
          })}
        </p>
      </header>
      <nav aria-label={t("contents")} className={styles.contents}>
        {index.groups.map((group) => (
          <section key={group.id} aria-labelledby={`th-group-${group.id}`}>
            <h3 id={`th-group-${group.id}`} lang={index.language}>
              {group.n ? <span className={styles.number}>{group.n}</span> : null}
              {texTitle(group.title)}
            </h3>
            <ol className={styles.unitList}>
              {group.units.map((unit) => (
                <li key={unit.id}>
                  <Link to={webUnitHref(course, unit.id)} lang={index.language}>
                    {unit.n ? <span className={styles.number}>{unit.n}</span> : null}
                    {texTitle(unit.title)}
                  </Link>
                  <span className={styles.unitMeta}>
                    {practiceOf(course, unit.id)?.lessons?.length ? (
                      <span className={styles.labTag}>{t("hasLabs")}</span>
                    ) : null}
                    {t("minutes", { count: minutesOf(unit.words) })}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </nav>
    </div>
  );
}
