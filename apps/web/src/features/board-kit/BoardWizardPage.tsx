import { useTranslation } from "react-i18next";
import { BoardWizard } from "./BoardWizard";
import styles from "./wizard.module.css";

/** The page around the wizard: what a board kit is, and where its full description lives. */
export function BoardWizardPage() {
  const { t } = useTranslation("kit");
  return (
    <section className={styles.page} aria-labelledby="kit-title">
      <header>
        <h1 id="kit-title" className={styles.title}>
          {t("heading")}
        </h1>
        <p>{t("intro")}</p>
      </header>
      <BoardWizard />
    </section>
  );
}
