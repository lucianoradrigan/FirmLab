import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import page from "@/features/chip/pages/page.module.css";
import { Icon } from "@/ui/Icon";
import styles from "./Circuits.module.css";

/** #/circuits: the circuits that go around a bare chip (Línea P). */
export function CircuitsHome() {
  const { t } = useTranslation("circuits");
  return (
    <div className={page.page}>
      <header className={page.hero}>
        <h1 className={page.title}>{t("home.title")}</h1>
        <p className={page.lead}>{t("home.lead")}</p>
      </header>
      <ul className={styles.cards}>
        <li>
          <Icon name="module" size={26} />
          <h2>
            <Link to="/circuits/minimal">{t("home.minimal.title")}</Link>
          </h2>
          <p>{t("home.minimal.text")}</p>
        </li>
        <li>
          <Icon name="volt" size={26} />
          <h2>
            <Link to="/circuits/power">{t("home.power.title")}</Link>
          </h2>
          <p>{t("home.power.text")}</p>
        </li>
      </ul>
    </div>
  );
}
