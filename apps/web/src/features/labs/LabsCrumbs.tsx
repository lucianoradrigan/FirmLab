import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { PROTOCOLS_PATH } from "@/features/protocols/paths";
import styles from "./LabsCrumbs.module.css";
import { LABS_PATH } from "./paths";

const PATHS = { guided: undefined, projects: undefined, protocols: PROTOCOLS_PATH } as const;

/**
 * «Labs › Guided», «Labs › Projects» or «Labs › Protocols › MQTT»: the way back to the Labs entry.
 * With `item`, the section is a link and the item is the page.
 */
export function LabsCrumbs({ current, item }: { readonly current: keyof typeof PATHS; readonly item?: string }) {
  const { t } = useTranslation("home");
  const to = PATHS[current];
  return (
    <nav aria-label={t("crumbs.label")} className={styles.crumbs}>
      <ol>
        <li>
          <Link to={LABS_PATH}>{t("crumbs.labs")}</Link>
        </li>
        {item && to ? (
          <>
            <li>
              <Link to={to}>{t(`crumbs.${current}`)}</Link>
            </li>
            <li aria-current="page">{item}</li>
          </>
        ) : (
          <li aria-current="page">{t(`crumbs.${current}`)}</li>
        )}
      </ol>
    </nav>
  );
}
