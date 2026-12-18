import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { COLEGIO_PROJECTS } from "@/content/colegio/projects";
import { Icon } from "@/ui/Icon";
import styles from "./Colegio.module.css";
import { COLEGIO_PATHS } from "./nav";
import { isFinished, useColegioProgress } from "./progress";

/** Etapa 24.2: the Colegio panel. Four big cards, no jargon. */
export function ColegioHome() {
  const { t } = useTranslation("colegio");
  const progress = useColegioProgress();
  const finished = COLEGIO_PROJECTS.filter((p) => isFinished(progress, p)).length;
  const cards = [
    { to: COLEGIO_PATHS.projects, key: "projects", icon: "steps", extra: t("home.cards.projects.progress", { done: finished, total: COLEGIO_PROJECTS.length }) },
    { to: COLEGIO_PATHS.create, key: "create", icon: "bulb", extra: null },
    { to: COLEGIO_PATHS.parts, key: "parts", icon: "module", extra: null },
    { to: COLEGIO_PATHS.teachers, key: "teachers", icon: "book", extra: null },
  ] as const;
  return (
    <section className={styles.page} aria-labelledby="colegio-title">
      <h1 id="colegio-title">{t("home.title")}</h1>
      <p className={styles.lead}>{t("home.lead")}</p>
      <nav aria-label={t("home.cardsLabel")}>
        <ul className={styles.cards}>
          {cards.map((c) => (
            <li key={c.key}>
              <Link to={c.to} className={styles.card}>
                <Icon name={c.icon} size={34} />
                <span className={styles.cardTitle}>{t(`home.cards.${c.key}.title`)}</span>
                <span>{t(`home.cards.${c.key}.text`)}</span>
                {c.extra ? (
                  <>
                    <span className={styles.meta}>{c.extra}</span>
                    <progress max={COLEGIO_PROJECTS.length} value={finished} aria-hidden="true" />
                  </>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
