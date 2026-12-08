import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { DrSieteAvatar } from "./DrSieteAvatar";
import styles from "./RadriganReaction.module.css";

/** A line from PhD Radrigan in a speech bubble, with his bust (decorative: his name is written). */
export function RadriganSays({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("assistant");
  return (
    <div className={styles.reaction}>
      <DrSieteAvatar state="idle" size={60} />
      <div className={styles.bubble}>
        <p className={styles.who}>{t("title")}</p>
        {children}
      </div>
    </div>
  );
}
