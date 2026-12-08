import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Icon, type IconName } from "@/ui/Icon";
import { dynamicT } from "./i18n";
import { TutorialLibrary } from "./TutorialLibrary";
import styles from "./pcb.module.css";

const HUB: readonly { to: string; key: string; icon: IconName }[] = [
  { to: "/pcb/calculators", key: "calculators", icon: "sliders" },
  { to: "/pcb/reference", key: "reference", icon: "board" },
  { to: "/pcb/check", key: "check", icon: "check" },
  { to: "/pcb/parts", key: "parts", icon: "search" },
];

/** #/pcb: the PCB course's practice side. Tutorials from the handbook, tools beside them. */
export function PcbHome() {
  const { t } = useTranslation("pcb");
  return (
    <section className={styles.page} aria-labelledby="pcb-title">
      <header className={styles.header}>
        <p className={styles.kicker}>{t("home.kicker")}</p>
        <h2 id="pcb-title">{t("home.title")}</h2>
        <p>{t("home.intro")}</p>
      </header>

      <ul className={`${styles.grid} ${styles.bare}`}>
        {HUB.map((h) => (
          <li key={h.key} className={styles.card}>
            <Link to={h.to} className={styles.hubLink}>
              <h3>
                <Icon name={h.icon} size={18} /> {dynamicT(t)(`home.hub.${h.key}.title`)}
              </h3>
              <span className={styles.muted}>{dynamicT(t)(`home.hub.${h.key}.text`)}</span>
            </Link>
          </li>
        ))}
      </ul>

      <TutorialLibrary />
    </section>
  );
}
