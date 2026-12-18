import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { Icon } from "./Icon";
import styles from "./BackBar.module.css";

/**
 * Etapa 25.1: the way back from a detail page to its list, at the top of the page: a «← All boards»
 * link and the breadcrumb «Boards › Arduino Uno R3». A plain link to the list (not history.back()):
 * it works the same whether the page was opened from the list, a search or a shared link, and the
 * browser's Back button keeps doing what it does (the list, one step back).
 */
export function BackBar({ to, back, section, current }: { readonly to: string; readonly back: string; readonly section: string; readonly current: string }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t("ui.whereYouAre")} className={styles.bar}>
      <Link to={to} className={styles.back}>
        <Icon name="back" size={16} />
        {back}
      </Link>
      <ol className={styles.crumbs}>
        <li>
          <Link to={to}>{section}</Link>
        </li>
        <li aria-current="page">{current}</li>
      </ol>
    </nav>
  );
}
