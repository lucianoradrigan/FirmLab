import type { Seccion } from "@firmlab/pack-schema/nivel";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { chooseSection, COLEGIO_PATH } from "@/platform/section";
import { Icon } from "@/ui/Icon";
import styles from "./WelcomePage.module.css";

/**
 * Etapa 24.1: the first visit asks «¿Universidad o Colegio?». The choice is kept in this browser
 * (platform/section.ts) and the tabs at the top change it at any time.
 */
export function WelcomePage() {
  const { t } = useTranslation("colegio");
  const navigate = useNavigate();
  const go = (section: Seccion) => {
    chooseSection(section);
    void navigate(section === "colegio" ? COLEGIO_PATH : "/");
  };
  return (
    <section className={styles.welcome} aria-labelledby="welcome-title">
      <h1 id="welcome-title">{t("welcome.title")}</h1>
      <p className={styles.lead}>{t("welcome.lead")}</p>
      <div className={styles.choices}>
        <button type="button" className={styles.choice} data-section="universidad" onClick={() => go("universidad")}>
          <Icon name="book" size={36} />
          <span className={styles.name}>{t("welcome.universidad.title")}</span>
          <span>{t("welcome.universidad.text")}</span>
        </button>
        <button type="button" className={styles.choice} data-section="colegio" onClick={() => go("colegio")}>
          <Icon name="school" size={36} />
          <span className={styles.name}>{t("welcome.colegio.title")}</span>
          <span>{t("welcome.colegio.text")}</span>
        </button>
      </div>
      <p className={styles.note}>{t("welcome.note")}</p>
    </section>
  );
}
