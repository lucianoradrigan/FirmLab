import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { Icon } from "@/ui/Icon";
import styles from "@/features/theme/ThemeToggle.module.css";

/** Settings in the top bar (Etapa 13.2): a gear next to the theme and language buttons. */
export function SettingsLink() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const here = /^\/settings/.test(pathname);
  const label = t("layout.nav.settings");
  return (
    <Link
      to="/settings"
      className={styles.button}
      aria-label={label}
      title={t("layout.navHint.settings")}
      aria-current={here ? "page" : undefined}
    >
      <Icon name="gear" size={18} />
    </Link>
  );
}
