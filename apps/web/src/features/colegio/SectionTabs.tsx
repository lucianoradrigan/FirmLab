import type { Seccion } from "@firmlab/pack-schema/nivel";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { chooseSection, COLEGIO_PATH, fixedSection, UNIVERSIDAD_PATH } from "@/platform/section";
import { Icon } from "@/ui/Icon";
import styles from "./SectionTabs.module.css";

const TABS = [
  { section: "universidad", to: UNIVERSIDAD_PATH, icon: "book" },
  { section: "colegio", to: COLEGIO_PATH, icon: "school" },
] as const satisfies readonly { section: Seccion; to: string; icon: "book" | "school" }[];

/**
 * Etapa 24.1: the two big tabs at the top of every page. A tab is a link to its section's start;
 * following it also keeps it as the reader's choice, so the start page opens there next time.
 * With a section fixed by the course server there is nothing to choose: no tabs.
 */
export function SectionTabs({ current }: { readonly current: Seccion }) {
  const { t } = useTranslation();
  if (fixedSection()) return null;
  return (
    <nav className={styles.tabs} aria-label={t("section.label")}>
      {TABS.map((tab) => (
        <Link
          key={tab.section}
          to={tab.to}
          className={styles.tab}
          data-section={tab.section}
          aria-current={tab.section === current ? "true" : undefined}
          onClick={() => chooseSection(tab.section)}
        >
          <Icon name={tab.icon} size={22} />
          <span className={styles.text}>
            <span className={styles.title}>{t(`section.${tab.section}.title`)}</span>
            <span className={styles.hint}>{t(`section.${tab.section}.hint`)}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
