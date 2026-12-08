import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import styles from "./LabsCrumbs.module.css";
import { LABS_PATH } from "./paths";

/** «Labs › Guided» or «Labs › Projects»: the way back to the Labs entry. */
export function LabsCrumbs({ current }: { readonly current: "guided" | "projects" }) {
  const { t } = useTranslation("home");
  return (
    <nav aria-label={t("crumbs.label")} className={styles.crumbs}>
      <ol>
        <li>
          <Link to={LABS_PATH}>{t("crumbs.labs")}</Link>
        </li>
        <li aria-current="page">{t(`crumbs.${current}`)}</li>
      </ol>
    </nav>
  );
}
