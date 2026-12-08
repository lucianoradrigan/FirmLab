import { useTranslation } from "react-i18next";
import { usePlayingMoment } from "./avatar-moments";
import { DrSieteAvatar } from "./DrSieteAvatar";
import styles from "./RadriganReaction.module.css";

/**
 * PhD Radrigan reacting beside the work (Etapa 13.10): while a moment plays (a step passed, a
 * build failed), his drawing shows it with one line in a speech bubble. The line names him, so
 * the drawing stays decorative; a polite live region reads the line.
 */
export function RadriganReaction({ concernedText }: { readonly concernedText?: string }) {
  const { t } = useTranslation("assistant");
  const moment = usePlayingMoment();
  const kind = moment && moment.kind !== "waving" ? moment.kind : null;
  return (
    <div className={styles.slot} aria-live="polite">
      {kind ? (
        <div className={styles.reaction}>
          <DrSieteAvatar state={kind} size={60} />
          <div className={styles.bubble}>
            <p className={styles.who}>{t("title")}</p>
            <p>{kind === "happy" ? t("reaction.happy") : (concernedText ?? t("reaction.concerned"))}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
