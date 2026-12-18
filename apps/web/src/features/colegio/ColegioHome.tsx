import { useTranslation } from "react-i18next";
import styles from "./Colegio.module.css";

/** Etapa 24.2: the Colegio panel. Four big cards, no jargon. */
export function ColegioHome() {
  const { t } = useTranslation("colegio");
  return (
    <section className={styles.page} aria-labelledby="colegio-title">
      <h1 id="colegio-title">{t("home.title")}</h1>
      <p className={styles.lead}>{t("home.lead")}</p>
    </section>
  );
}
