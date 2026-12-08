import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import face from "@/assets/assistant/dr-siete-face.webp";
import styles from "./RadriganReaction.module.css";

/** A line from PhD Radrigan in a speech bubble, with his small face (decorative: his name is written). */
export function RadriganSays({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation("assistant");
  return (
    <div className={styles.reaction}>
      <img src={face} alt="" width={36} height={36} className={styles.face} />
      <div className={styles.bubble}>
        <p className={styles.who}>{t("title")}</p>
        {children}
      </div>
    </div>
  );
}
