import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { COLEGIO_PROJECTS } from "@/content/colegio/projects";
import styles from "./Colegio.module.css";
import { COLEGIO_PATHS } from "./nav";
import { isFinished, stepsDone, useColegioProgress } from "./progress";
import { useProjectText } from "./project-text";

/** Etapa 24.3: the ten projects, in order, each with how far you got. */
export function ProjectsPage() {
  const { t } = useTranslation("colegio");
  const text = useProjectText();
  const progress = useColegioProgress();
  return (
    <section className={styles.page} aria-labelledby="projects-title">
      <h1 id="projects-title">{t("list.title")}</h1>
      <p className={styles.lead}>{t("list.lead")}</p>
      <ol className={styles.list}>
        {COLEGIO_PROJECTS.map((p, i) => {
          const done = stepsDone(progress, p);
          return (
            <li key={p.id}>
              <Link to={`${COLEGIO_PATHS.projects}/${p.id}`} className={styles.item}>
                <span className={styles.kicker}>{t("project.number", { n: i + 1, total: COLEGIO_PROJECTS.length })}</span>
                <span className={styles.itemTitle}>{text(p.id).title}</span>
                <span>{text(p.id).goal.split(". ")[0]}.</span>
                {isFinished(progress, p) ? (
                  <span className={styles.badge}>{t("list.finished")}</span>
                ) : (
                  <span className={styles.meta}>{t("project.progress", { done, total: p.checks.length })}</span>
                )}
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
