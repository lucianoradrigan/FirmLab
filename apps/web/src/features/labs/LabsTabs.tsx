import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { PROJECTS_PATH } from "@/features/integration/paths";
import { Icon } from "@/ui/Icon";
import styles from "./LabsTabs.module.css";

/**
 * Labs has two parts (Etapa 13.4): guided labs, to learn step by step, and projects, to build
 * freely. Links with aria-current, so each part has its own address and the keyboard just tabs.
 */
export function LabsTabs({ current }: { current: "guided" | "projects" }) {
  const { t } = useTranslation("home");
  const tabs = [
    { key: "guided", to: "/lessons", icon: "check" },
    { key: "projects", to: PROJECTS_PATH, icon: "fam-connectivity" },
  ] as const;
  return (
    <nav className={styles.tabs} aria-label={t("labsTabs.label")}>
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          className={styles.tab}
          aria-current={tab.key === current ? "page" : undefined}
        >
          <Icon name={tab.icon} size={18} />
          <span>
            <b>{t(`labsTabs.${tab.key}.title`)}</b>
            <small>{t(`labsTabs.${tab.key}.text`)}</small>
          </span>
        </Link>
      ))}
    </nav>
  );
}
