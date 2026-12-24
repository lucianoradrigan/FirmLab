import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { COLEGIO_EXTRA, COLEGIO_MAIN, type ColegioProject } from "@/content/colegio/projects";
import styles from "./Colegio.module.css";
import { COLEGIO_PATHS } from "./nav";
import { isFinished, stepsDone, useColegioProgress } from "./progress";
import { useProjectNumber, useProjectText } from "./project-text";

/** Etapa 24.3: the ten projects, in order, each with how far you got; then the extra ones (T2b.10). */
export function ProjectsPage() {
  const { t } = useTranslation("colegio");
  return (
    <section className={styles.page} aria-labelledby="projects-title">
      <h1 id="projects-title">{t("list.title")}</h1>
      <p className={styles.lead}>{t("list.lead")}</p>
      <ProjectList projects={COLEGIO_MAIN} />
      <h2>{t("list.extraTitle")}</h2>
      <p>{t("list.extraLead")}</p>
      <ProjectList projects={COLEGIO_EXTRA} />
    </section>
  );
}

function ProjectList({ projects }: { readonly projects: readonly ColegioProject[] }) {
  const { t } = useTranslation("colegio");
  const text = useProjectText();
  const number = useProjectNumber();
  const progress = useColegioProgress();
  return (
    <ol className={styles.list}>
      {projects.map((p) => {
        const done = stepsDone(progress, p);
        return (
          <li key={p.id}>
            <Link to={`${COLEGIO_PATHS.projects}/${p.id}`} className={styles.item}>
              <span className={styles.kicker}>{number(p.id)}</span>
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
  );
}
